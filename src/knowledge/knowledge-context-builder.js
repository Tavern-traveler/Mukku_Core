
'use strict';

const DEFAULT_MAX_CHARACTERS = 12000;

const ENTRY_TYPES = new Set([
    'fact',
    'preference',
    'project',
    'rule',
    'note'
]);

const CONFIDENCE_LEVELS = new Set([
    'confirmed',
    'unverified'
]);

const RELATION_TYPES = new Set([
    'related',
    'supports',
    'contradicts'
]);

const ENTRY_FIELDS = new Set([
    'id',
    'type',
    'content',
    'source',
    'confidence',
    'createdAt',
    'updatedAt'
]);

const RELATION_FIELDS = new Set([
    'id',
    'type',
    'source',
    'from',
    'to'
]);

function requireObject(value, label) {
    if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError(
            `${label} должен быть обычным объектом.`
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            `${label} должен быть обычным объектом.`
        );
    }

    return value;
}

function rejectUnknownFields(value, allowedFields, label) {
    for (const key of Object.keys(value)) {
        if (!allowedFields.has(key)) {
            throw new TypeError(
                `${label}: неизвестное поле "${key}".`
            );
        }
    }
}

function requireNonEmptyString(value, label) {
    if (
        typeof value !== 'string' ||
        value.trim().length === 0
    ) {
        throw new TypeError(
            `${label} должен быть непустой строкой.`
        );
    }

    return value.trim();
}

function validateDate(value, label) {
    const normalized = requireNonEmptyString(
        value,
        label
    );

    if (Number.isNaN(Date.parse(normalized))) {
        throw new TypeError(
            `${label} должен содержать корректную дату.`
        );
    }

    return value;
}

function validateEntry(entry, label) {
    requireObject(entry, label);

    rejectUnknownFields(
        entry,
        ENTRY_FIELDS,
        label
    );

    // ID возвращается в нормализованном виде.
    const id = requireNonEmptyString(
        entry.id,
        `${label}.id`
    );

    if (!ENTRY_TYPES.has(entry.type)) {
        throw new TypeError(
            `${label}.type имеет недопустимое значение.`
        );
    }

    requireNonEmptyString(
        entry.content,
        `${label}.content`
    );

    requireNonEmptyString(
        entry.source,
        `${label}.source`
    );

    if (!CONFIDENCE_LEVELS.has(entry.confidence)) {
        throw new TypeError(
            `${label}.confidence имеет недопустимое значение.`
        );
    }

    validateDate(
        entry.createdAt,
        `${label}.createdAt`
    );

    validateDate(
        entry.updatedAt,
        `${label}.updatedAt`
    );

    return {
        ...entry,
        id
    };
}

function validateRelation(relation, label) {
    requireObject(relation, label);

    rejectUnknownFields(
        relation,
        RELATION_FIELDS,
        label
    );

    const id = requireNonEmptyString(
        relation.id,
        `${label}.id`
    );

    if (!RELATION_TYPES.has(relation.type)) {
        throw new TypeError(
            `${label}.type имеет недопустимое значение.`
        );
    }

    requireNonEmptyString(
        relation.source,
        `${label}.source`
    );

    // Проверяем и нормализуем обе связанные записи.
    const from = validateEntry(
        relation.from,
        `${label}.from`
    );

    const to = validateEntry(
        relation.to,
        `${label}.to`
    );

    // Сравниваются уже нормализованные ID.
    if (from.id === to.id) {
        throw new TypeError(
            `${label}: связь не может соединять запись саму с собой.`
        );
    }

    return {
        ...relation,
        id,
        from,
        to
    };
}

function validateUniqueEntryIds(known, uncertain) {
    const ids = new Set();

    for (const entry of [...known, ...uncertain]) {
        const id = requireNonEmptyString(
            entry.id,
            'ID записи'
        );

        if (ids.has(id)) {
            throw new TypeError(
                `Обнаружен повторяющийся ID записи: ${id}.`
            );
        }

        ids.add(id);
    }
}

function stableSerialize(value) {
    if (Array.isArray(value)) {
        return `[${value.map(stableSerialize).join(',')}]`;
    }

    if (value !== null && typeof value === 'object') {
        const keys = Object.keys(value).sort();

        return `{${keys.map(key =>
            `${JSON.stringify(key)}:${stableSerialize(value[key])}`
        ).join(',')}}`;
    }

    return JSON.stringify(value);
}

function normalizeRelations(relations, label) {
    const unique = new Map();

    for (let index = 0; index < relations.length; index++) {
        const relation = validateRelation(
            relations[index],
            `${label}[${index}]`
        );

        // Ключом выступает нормализованный ID.
        const existing = unique.get(relation.id);

        if (existing) {
            if (
                stableSerialize(existing) !==
                stableSerialize(relation)
            ) {
                throw new TypeError(
                    `${label}: один id описывает разные связи.`
                );
            }

            continue;
        }

        unique.set(relation.id, relation);
    }

    return [...unique.values()];
}

function validateOptions(options) {
    requireObject(
        options,
        'Параметры построения контекста'
    );

    const allowedKeys = new Set([
        'maxCharacters'
    ]);

    rejectUnknownFields(
        options,
        allowedKeys,
        'Параметры построения контекста'
    );

    const maxCharacters =
        options.maxCharacters === undefined
            ? DEFAULT_MAX_CHARACTERS
            : options.maxCharacters;

    if (
        !Number.isSafeInteger(maxCharacters) ||
        maxCharacters < 1
    ) {
        throw new TypeError(
            'maxCharacters должен быть положительным безопасным целым числом.'
        );
    }

    return { maxCharacters };
}

function getSerializedLength(value) {
    let serialized;

    try {
        serialized = JSON.stringify(value);
    } catch (error) {
        throw new TypeError(
            'Результат контекста невозможно сериализовать в JSON.',
            { cause: error }
        );
    }

    if (typeof serialized !== 'string') {
        throw new TypeError(
            'Результат контекста невозможно сериализовать в JSON.'
        );
    }

    return serialized.length;
}

function createContextResult(
    state,
    totals,
    query,
    hasKnowledge,
    maxCharacters
) {
    const sourceSet = new Set();

    for (const entry of [...state.known, ...state.uncertain]) {
        sourceSet.add(entry.source);
    }

    for (const relation of state.relations) {
        sourceSet.add(relation.source);
        sourceSet.add(relation.from.source);
        sourceSet.add(relation.to.source);
    }

    const omitted = {
        known: totals.known - state.known.length,
        uncertain: totals.uncertain - state.uncertain.length,
        relations: totals.relations - state.relations.length,
        contradictions:
            totals.contradictions - state.contradictions.length
    };

    const truncated = Object.values(omitted).some(
        count => count > 0
    );

    const unknown = hasKnowledge
        ? []
        : [{
            query,
            reason: 'В памяти не найдено подходящих подтверждённых или неподтверждённых сведений.'
        }];

    const result = {
        query,
        known: state.known,
        uncertain: state.uncertain,
        relations: state.relations,
        contradictions: state.contradictions,
        unknown,
        sources: [...sourceSet],

        summary: {
            known: state.known.length,
            uncertain: state.uncertain.length,
            relations: state.relations.length,
            contradictions: state.contradictions.length,
            unknown: unknown.length
        },

        metadata: {
            truncated,
            maxCharacters,
            actualCharacters: 0,
            omitted
        }
    };

    // actualCharacters сам входит в сериализованный результат.
    // Повторяем расчёт, пока его значение не стабилизируется.
    for (let attempt = 0; attempt < 10; attempt++) {
        const actualCharacters = getSerializedLength(result);

        if (
            actualCharacters ===
            result.metadata.actualCharacters
        ) {
            return result;
        }

        result.metadata.actualCharacters = actualCharacters;
    }

    throw new Error(
        'Не удалось стабилизировать размер результата контекста.'
    );
}

class KnowledgeContextBuilder {
    build(analysis, options = {}) {
        requireObject(
            analysis,
            'Результат анализа'
        );

        const { maxCharacters } = validateOptions(options);

        const query = requireNonEmptyString(
            analysis.query,
            'analysis.query'
        );

        if (
            !Array.isArray(analysis.knowledge) ||
            !Array.isArray(analysis.uncertain) ||
            !Array.isArray(analysis.relations) ||
            !Array.isArray(analysis.contradictions)
        ) {
            throw new TypeError(
                'Результат анализа имеет некорректную структуру.'
            );
        }

        const known = analysis.knowledge.map(
            (entry, index) => {
                const normalizedEntry = validateEntry(
                    entry,
                    `knowledge[${index}]`
                );

                if (normalizedEntry.confidence !== 'confirmed') {
                    throw new TypeError(
                        'В knowledge обнаружена неподтверждённая запись.'
                    );
                }

                return normalizedEntry;
            }
        );

        const uncertain = analysis.uncertain.map(
            (entry, index) => {
                const normalizedEntry = validateEntry(
                    entry,
                    `uncertain[${index}]`
                );

                if (normalizedEntry.confidence !== 'unverified') {
                    throw new TypeError(
                        'В uncertain обнаружена запись с неверным уровнем достоверности.'
                    );
                }

                return normalizedEntry;
            }
        );

        validateUniqueEntryIds(known, uncertain);

        const relations = normalizeRelations(
            analysis.relations,
            'relations'
        );

        const contradictions = normalizeRelations(
            analysis.contradictions,
            'contradictions'
        );

        const relationById = new Map(
            relations.map(relation => [
                relation.id,
                relation
            ])
        );

        for (const contradiction of contradictions) {
            const relation = relationById.get(contradiction.id);

            if (
                !relation ||
                relation.type !== 'contradicts' ||
                stableSerialize(relation) !==
                stableSerialize(contradiction)
            ) {
                throw new TypeError(
                    'Противоречие отсутствует в relations или не соответствует исходной связи.'
                );
            }
        }

        const expectedContradictions = relations.filter(
            relation => relation.type === 'contradicts'
        );

        if (
            expectedContradictions.length !==
            contradictions.length
        ) {
            throw new TypeError(
                'Список contradictions не соответствует relations.'
            );
        }

        const hasKnowledge =
            known.length > 0 ||
            uncertain.length > 0;

        const totals = {
            known: known.length,
            uncertain: uncertain.length,
            relations: relations.length,
            contradictions: contradictions.length
        };

        const state = {
            known: [],
            uncertain: [],
            relations: [],
            contradictions: []
        };

        function tryInclude(updateState) {
            const candidateState = {
                known: [...state.known],
                uncertain: [...state.uncertain],
                relations: [...state.relations],
                contradictions: [...state.contradictions]
            };

            updateState(candidateState);

            const candidate = createContextResult(
                candidateState,
                totals,
                query,
                hasKnowledge,
                maxCharacters
            );

            if (
                candidate.metadata.actualCharacters <=
                maxCharacters
            ) {
                state.known = candidateState.known;
                state.uncertain = candidateState.uncertain;
                state.relations = candidateState.relations;
                state.contradictions = candidateState.contradictions;

                return true;
            }

            return false;
        }

        // Проверяем, помещается ли обязательная структура.
        const emptyResult = createContextResult(
            state,
            totals,
            query,
            hasKnowledge,
            maxCharacters
        );

        if (
            emptyResult.metadata.actualCharacters >
            maxCharacters
        ) {
            throw new RangeError(
                'maxCharacters слишком мал для обязательной структуры контекста.'
            );
        }

        // Приоритет 1: подтверждённые знания.
        for (const entry of known) {
            tryInclude(candidate => {
                candidate.known.push(entry);
            });
        }

        // Приоритет 2: противоречия целиком.
        // Каждое противоречие одновременно попадает
        // в relations и contradictions.
        for (const contradiction of contradictions) {
            tryInclude(candidate => {
                candidate.relations.push(contradiction);
                candidate.contradictions.push(contradiction);
            });
        }

        // Приоритет 3: неподтверждённые знания.
        for (const entry of uncertain) {
            tryInclude(candidate => {
                candidate.uncertain.push(entry);
            });
        }

        // Приоритет 4: обычные связи.
        const ordinaryRelations = relations.filter(
            relation => relation.type !== 'contradicts'
        );

        for (const relation of ordinaryRelations) {
            tryInclude(candidate => {
                candidate.relations.push(relation);
            });
        }

        return createContextResult(
            state,
            totals,
            query,
            hasKnowledge,
            maxCharacters
        );
    }
}

module.exports = KnowledgeContextBuilder;
module.exports.KnowledgeContextBuilder = KnowledgeContextBuilder;
