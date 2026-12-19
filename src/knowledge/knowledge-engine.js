
'use strict';

const CONFIDENCE_LEVELS = [
    'confirmed',
    'unverified',
    'rejected'
];

const RELATION_TYPES = new Set([
    'related',
    'supports',
    'contradicts'
]);


function rejectUnknownFields(value, allowedFields, label) {
    if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError(`${label} должен быть обычным объектом.`);
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(`${label} должен быть обычным объектом.`);
    }

    for (const field of Object.keys(value)) {
        if (!allowedFields.has(field)) {
            throw new TypeError(
                `Неизвестное поле "${field}" в ${label}.`
            );
        }
    }
}


function requireNonEmptyString(value, label) {
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new TypeError(`${label} должен быть непустой строкой.`);
    }

    return value.trim();
}


function validateLimit(limit) {
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new RangeError(
            'Лимит должен быть целым числом от 1 до 100.'
        );
    }

    return limit;
}


class KnowledgeEngine {
    #memory;

    constructor({ memory } = {}) {
        if (
            !memory ||
            typeof memory.search !== 'function' ||
            typeof memory.get !== 'function' ||
            typeof memory.getRelations !== 'function'
        ) {
            throw new TypeError(
                'Необходимо передать совместимый MemoryStore.'
            );
        }

        this.#memory = memory;
    }

    async analyze(query, options = {}) {
        const normalizedQuery = requireNonEmptyString(
            query,
            'Поисковый запрос'
        );

        rejectUnknownFields(
            options,
            new Set(['limit']),
            'параметров analyze'
        );

        const limit = options.limit === undefined
            ? 20
            : validateLimit(options.limit);

        const results = await Promise.all(
            CONFIDENCE_LEVELS.map(confidence =>
                this.#memory.search({
                    query: normalizedQuery,
                    confidence,
                    limit
                })
            )
        );

        const [confirmed, unverified, rejected] = results;

        for (const result of results) {
            if (!Array.isArray(result)) {
                throw new TypeError(
                    'Результат memory.search() должен быть массивом.'
                );
            }
        }

        for (const entries of results) {
            for (const entry of entries) {
                if (
                    entry === null ||
                    typeof entry !== 'object' ||
                    Array.isArray(entry) ||
                    typeof entry.id !== 'string' ||
                    entry.id.trim().length === 0
                ) {
                    throw new TypeError(
                        'Результат memory.search() содержит некорректную запись.'
                    );
                }
            }
        }

        const activeEntries = [
            ...confirmed,
            ...unverified
        ];

        const relations = await this.#collectRelations(
            activeEntries
        );

        const contradictions = relations.filter(
            relation => relation.type === 'contradicts'
        );

        return {
            query: normalizedQuery,

            knowledge: confirmed,
            uncertain: unverified,
            excluded: rejected,

            relations,
            contradictions,

            summary: {
                confirmed: confirmed.length,
                unverified: unverified.length,
                rejected: rejected.length,
                relations: relations.length,
                contradictions: contradictions.length
            }
        };
    }

    
async #collectRelations(entries) {
    const relationMap = new Map();

    for (const entry of entries) {
        const entryRelations = await this.#memory.getRelations(
            entry.id
        );

        if (entryRelations === null) {
            continue;
        }

        if (!Array.isArray(entryRelations)) {
            throw new TypeError(
                'Результат getRelations() должен быть массивом или null.'
            );
        }

        for (const relation of entryRelations) {
            if (
                !relation ||
                typeof relation !== 'object' ||
                Array.isArray(relation)
            ) {
                throw new TypeError(
                    'Обнаружены некорректные данные связи.'
                );
            }

            if (
                typeof relation.id !== 'string' ||
                relation.id.trim().length === 0
            ) {
                throw new TypeError(
                    'Связь должна иметь непустой строковый ID.'
                );
            }

            if (
                typeof relation.fromId !== 'string' ||
                relation.fromId.trim().length === 0
            ) {
                throw new TypeError(
                    'Связь должна иметь непустой строковый fromId.'
                );
            }

            if (
                typeof relation.toId !== 'string' ||
                relation.toId.trim().length === 0
            ) {
                throw new TypeError(
                    'Связь должна иметь непустой строковый toId.'
                );
            }

            if (!RELATION_TYPES.has(relation.type)) {
                continue;
            }

            if (relation.fromId === relation.toId) {
                throw new TypeError(
                    'Связь не может соединять запись саму с собой.'
                );
            }

            if (
                typeof relation.source !== 'string' ||
                relation.source.trim().length === 0
            ) {
                throw new TypeError(
                    'Связь должна иметь непустой строковый source.'
                );
            }

            if (
                relation.fromId !== entry.id &&
                relation.toId !== entry.id
            ) {
                throw new Error(
                    `getRelations("${entry.id}") вернул связь, ` +
                    'не относящуюся к запрошенной записи.'
                );
            }

            const existing = relationMap.get(relation.id);

            if (existing) {
                const isIdentical =
                    existing.id === relation.id &&
                    existing.fromId === relation.fromId &&
                    existing.toId === relation.toId &&
                    existing.type === relation.type &&
                    existing.source === relation.source &&
                    existing.createdAt === relation.createdAt;

                if (!isIdentical) {
                    throw new Error(
                        `Обнаружен конфликт данных связи с ID "${relation.id}".`
                    );
                }

                continue;
            }

            relationMap.set(relation.id, relation);
        }
    }

    const result = [];

    for (const relation of relationMap.values()) {
        const from = await this.#memory.get(relation.fromId);
        const to = await this.#memory.get(relation.toId);

        if (from === null || to === null) {
            continue;
        }

        if (
            !from ||
            typeof from !== 'object' ||
            Array.isArray(from) ||
            !to ||
            typeof to !== 'object' ||
            Array.isArray(to)
        ) {
            throw new TypeError(
                'MemoryStore.get() вернул некорректную запись.'
            );
        }

        if (from.id !== relation.fromId) {
            throw new Error(
                'MemoryStore.get() вернул запись с несовпадающим fromId.'
            );
        }

        if (to.id !== relation.toId) {
            throw new Error(
                'MemoryStore.get() вернул запись с несовпадающим toId.'
            );
        }

        // Отклонённые записи не должны попадать
        // в активный контекст через связи.
        if (
            from.confidence === 'rejected' ||
            to.confidence === 'rejected'
        ) {
            continue;
        }

        result.push({
            id: relation.id,
            type: relation.type,
            source: relation.source,
            from,
            to
        });
    }

    return result;
}

}


module.exports = KnowledgeEngine;
module.exports.KnowledgeEngine = KnowledgeEngine;

