
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const VERSION = 3;
const LEGACY_VERSIONS = new Set([1, 2]);

const ENTRY_TYPES = new Set([
    'fact',
    'preference',
    'project',
    'rule',
    'note'
]);

const CONFIDENCE_LEVELS = new Set([
    'confirmed',
    'unverified',
    'rejected'
]);

const RELATION_TYPES = new Set([
    'related',
    'supports',
    'contradicts'
]);

const HISTORY_OPERATIONS = new Set([
    'created',
    'updated',
    'confirmed',
    'rejected',
    'deleted'
]);

const ACTORS = new Set([
    'user',
    'assistant',
    'system',
    'unknown'
]);

const GENESIS_HASH = '0'.repeat(64);

function isPlainObject(value) {
    if (value === null || typeof value !== 'object') {
        return false;
    }

    const prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
}

function rejectUnknownFields(value, allowedFields, label) {
    if (!isPlainObject(value)) {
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

function generateUniqueId(idGenerator, existingIds, label) {
    const id = requireNonEmptyString(
        idGenerator(),
        `Сгенерированный ID ${label}`
    );

    if (existingIds.has(id)) {
        throw new Error(
            `Генератор создал повторяющийся ID ${label}: ${id}.`
        );
    }

    return id;
}

function validateDate(value, label) {
    if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        Number.isNaN(Date.parse(value))
    ) {
        throw new TypeError(`${label} содержит некорректную дату.`);
    }

    return value;
}

function validateEntry(entry) {
    rejectUnknownFields(
        entry,
        new Set([
            'id',
            'type',
            'content',
            'source',
            'confidence',
            'createdAt',
            'updatedAt'
        ]),
        'записи памяти'
    );

    const id = requireNonEmptyString(entry.id, 'ID записи');
    const content = requireNonEmptyString(
        entry.content,
        'Содержимое записи'
    );
    const source = requireNonEmptyString(
        entry.source,
        'Источник записи'
    );

    if (!ENTRY_TYPES.has(entry.type)) {
        throw new TypeError('Некорректный тип записи памяти.');
    }

    if (!CONFIDENCE_LEVELS.has(entry.confidence)) {
        throw new TypeError('Некорректный уровень достоверности.');
    }

    const createdAt = validateDate(entry.createdAt, 'createdAt');
    const updatedAt = validateDate(entry.updatedAt, 'updatedAt');

    return {
        id,
        type: entry.type,
        content,
        source,
        confidence: entry.confidence,
        createdAt,
        updatedAt
    };
}

function validateRelation(relation) {
    rejectUnknownFields(
        relation,
        new Set([
            'id',
            'fromId',
            'toId',
            'type',
            'source',
            'createdAt'
        ]),
        'связи памяти'
    );

    const id = requireNonEmptyString(relation.id, 'ID связи');
    const fromId = requireNonEmptyString(
        relation.fromId,
        'fromId'
    );
    const toId = requireNonEmptyString(
        relation.toId,
        'toId'
    );
    const source = requireNonEmptyString(
        relation.source,
        'Источник связи'
    );

    if (fromId === toId) {
        throw new TypeError('Связь записи с самой собой запрещена.');
    }

    if (!RELATION_TYPES.has(relation.type)) {
        throw new TypeError('Некорректный тип связи.');
    }

    return {
        id,
        fromId,
        toId,
        type: relation.type,
        source,
        createdAt: validateDate(relation.createdAt, 'createdAt')
    };
}

function canonicalize(value) {
    if (value === null || typeof value !== 'object') {
        return value;
    }

    if (Array.isArray(value)) {
        return value.map(canonicalize);
    }

    const result = {};

    for (const key of Object.keys(value).sort()) {
        result[key] = canonicalize(value[key]);
    }

    return result;
}

function canonicalStringify(value) {
    return JSON.stringify(canonicalize(value));
}

function calculateEventHash(event) {
    const { hash, ...eventWithoutHash } = event;

    return crypto
        .createHash('sha256')
        .update(canonicalStringify(eventWithoutHash), 'utf8')
        .digest('hex');
}

function validateHistoryEvent(event, expectedSequence, previousHash) {
    rejectUnknownFields(
        event,
        new Set([
            'id',
            'entryId',
            'operation',
            'timestamp',
            'actor',
            'source',
            'reason',
            'before',
            'after',
            'sequence',
            'previousHash',
            'hash'
        ]),
        'события истории'
    );

    const id = requireNonEmptyString(event.id, 'ID события');
    const entryId = requireNonEmptyString(
        event.entryId,
        'ID записи в истории'
    );
    const actor = requireNonEmptyString(event.actor, 'Автор события');
    const source = requireNonEmptyString(
        event.source,
        'Источник события'
    );
    const reason = requireNonEmptyString(
        event.reason,
        'Причина события'
    );

    if (!HISTORY_OPERATIONS.has(event.operation)) {
        throw new TypeError('Некорректная операция в истории.');
    }

    if (!ACTORS.has(actor)) {
        throw new TypeError('Некорректный автор события.');
    }

    const timestamp = validateDate(event.timestamp, 'timestamp');

    if (
        !Number.isSafeInteger(event.sequence) ||
        event.sequence !== expectedSequence
    ) {
        throw new Error(
            `Нарушена последовательность истории: ожидалось событие ${expectedSequence}.`
        );
    }

    if (
        typeof event.previousHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(event.previousHash) ||
        event.previousHash !== previousHash
    ) {
        throw new Error(
            `Нарушена цепочка истории перед событием ${event.sequence}.`
        );
    }

    if (
        typeof event.hash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(event.hash)
    ) {
        throw new Error(
            `Некорректный хеш события ${event.sequence}.`
        );
    }

    let before = null;
    let after = null;

    if (event.before !== null) {
        before = validateEntry(event.before);
    }

    if (event.after !== null) {
        after = validateEntry(event.after);
    }

    if (before && before.id !== entryId) {
        throw new Error(
            `ID записи before не совпадает в событии ${event.sequence}.`
        );
    }

    if (after && after.id !== entryId) {
        throw new Error(
            `ID записи after не совпадает в событии ${event.sequence}.`
        );
    }

    if (event.operation === 'created' && (before !== null || after === null)) {
        throw new Error('Некорректные снимки события created.');
    }

    if (event.operation === 'deleted' && (before === null || after !== null)) {
        throw new Error('Некорректные снимки события deleted.');
    }

    if (
        ['updated', 'confirmed', 'rejected'].includes(event.operation) &&
        (before === null || after === null)
    ) {
        throw new Error(
            `Некорректные снимки события ${event.operation}.`
        );
    }

    const normalized = {
        id,
        entryId,
        operation: event.operation,
        timestamp,
        actor,
        source,
        reason,
        before,
        after,
        sequence: event.sequence,
        previousHash: event.previousHash,
        hash: event.hash
    };

    const expectedHash = calculateEventHash(normalized);

    if (expectedHash !== event.hash) {
        throw new Error(
            `Проверка хеша истории не пройдена: событие ${event.sequence}.`
        );
    }

    return normalized;
}

function validateHistory(history) {
    if (!Array.isArray(history)) {
        throw new TypeError('history должен быть массивом.');
    }

    const ids = new Set();
    const result = [];
    let previousHash = GENESIS_HASH;

    for (let index = 0; index < history.length; index += 1) {
        const event = validateHistoryEvent(
            history[index],
            index + 1,
            previousHash
        );

        if (ids.has(event.id)) {
            throw new Error(
                `Обнаружен повторяющийся ID события: ${event.id}.`
            );
        }

        ids.add(event.id);
        result.push(event);
        previousHash = event.hash;
    }

    return result;
}

function validateEntries(entries) {
    if (!Array.isArray(entries)) {
        throw new TypeError('entries должен быть массивом.');
    }

    const ids = new Set();

    return entries.map(entry => {
        const normalized = validateEntry(entry);

        if (ids.has(normalized.id)) {
            throw new Error(
                `Повторяющийся ID записи: ${normalized.id}.`
            );
        }

        ids.add(normalized.id);

        return normalized;
    });
}

function validateRelations(relations, entries) {
    if (!Array.isArray(relations)) {
        throw new TypeError('relations должен быть массивом.');
    }

    const entryIds = new Set(entries.map(entry => entry.id));
    const relationIds = new Set();

    return relations.map(relation => {
        const normalized = validateRelation(relation);

        if (relationIds.has(normalized.id)) {
            throw new Error(
                `Обнаружен повторяющийся ID связи: ${normalized.id}.`
            );
        }

        if (
            !entryIds.has(normalized.fromId) ||
            !entryIds.has(normalized.toId)
        ) {
            throw new Error(
                `Связь ${normalized.id} ссылается на отсутствующую запись.`
            );
        }

        relationIds.add(normalized.id);

        return normalized;
    });
}

function validateDocument(document) {
    rejectUnknownFields(
        document,
        new Set(['version', 'entries', 'relations', 'history']),
        'документа памяти'
    );

    if (!isPlainObject(document) || document.version !== VERSION) {
        throw new Error('Неподдерживаемая версия хранилища памяти.');
    }

    const entries = validateEntries(document.entries);
    const relations = validateRelations(document.relations, entries);
    const history = validateHistory(document.history);

    return {
        version: VERSION,
        entries,
        relations,
        history
    };
}

function normalizeContent(content) {
    return content
        .normalize('NFKC')
        .toLocaleLowerCase('ru-RU')
        .trim()
        .replace(/\s+/gu, ' ');
}

function cloneEntry(entry) {
    return entry === null ? null : { ...entry };
}

function cloneRelation(relation) {
    return { ...relation };
}

function cloneHistoryEvent(event) {
    return {
        ...event,
        before: cloneEntry(event.before),
        after: cloneEntry(event.after)
    };
}

function validateLimit(limit) {
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new RangeError('Лимит должен быть целым числом от 1 до 100.');
    }

    return limit;
}

function validateMetadata(metadata = {}) {
    rejectUnknownFields(
        metadata,
        new Set(['actor', 'source', 'reason']),
        'метаданных события'
    );

    if (
        metadata.source === undefined ||
        metadata.reason === undefined
    ) {
        throw new TypeError(
            'Не заполнены обязательные поля метаданных события: source и reason.'
        );
    }

    const actor = metadata.actor ?? 'unknown';

    if (!ACTORS.has(actor)) {
        throw new TypeError('Некорректный actor.');
    }

    return {
        actor,
        source: requireNonEmptyString(
            metadata.source,
            'Источник события'
        ),
        reason: requireNonEmptyString(
            metadata.reason,
            'Причина события'
        )
    };
}

class MemoryStore {
    #filePath;
    #clock;
    #idGenerator;
    #entries = [];
    #relations = [];
    #history = [];
    #initialized = false;
    #initializationPromise = null;
    #writeQueue = Promise.resolve();

    constructor({
        filePath,
        clock = () => new Date(),
        idGenerator = () => crypto.randomUUID()
    } = {}) {
        if (typeof filePath !== 'string' || filePath.trim() === '') {
            throw new TypeError('Необходимо указать filePath.');
        }

        if (typeof clock !== 'function') {
            throw new TypeError('clock должен быть функцией.');
        }

        if (typeof idGenerator !== 'function') {
            throw new TypeError('idGenerator должен быть функцией.');
        }

        this.#filePath = path.resolve(filePath);
        this.#clock = clock;
        this.#idGenerator = idGenerator;
    }

    async initialize() {
        if (this.#initialized) {
            return;
        }

        if (this.#initializationPromise) {
            return this.#initializationPromise;
        }

        this.#initializationPromise = this.#load();

        try {
            await this.#initializationPromise;
            this.#initialized = true;
        } catch (error) {
            this.#initializationPromise = null;
            throw error;
        }
    }

    async #load() {
        await fs.mkdir(path.dirname(this.#filePath), {
            recursive: true
        });

        let raw;

        try {
            raw = await fs.readFile(this.#filePath, 'utf8');
        } catch (error) {
            if (error.code !== 'ENOENT') {
                throw error;
            }

            await this.#persist([], [], []);
            this.#entries = [];
            this.#relations = [];
            this.#history = [];

            return;
        }

        let document;

        try {
            document = JSON.parse(raw);
        } catch (error) {
            throw new Error(
                'Хранилище памяти содержит некорректный JSON.',
                { cause: error }
            );
        }

        if (!isPlainObject(document)) {
            throw new Error('Некорректная структура хранилища памяти.');
        }

        if (LEGACY_VERSIONS.has(document.version)) {
            let entries;
            let relations = [];

            try {
                entries = validateEntries(document.entries);

                if (document.version === 2) {
                    relations = validateRelations(
                        document.relations,
                        entries
                    );
                }
            } catch (error) {
                throw new Error(
                    `Ошибка миграции хранилища v${document.version}: ${error.message}`,
                    { cause: error }
                );
            }

            // Историю задним числом не создаём.
            // Существующие записи и связи сохраняются.
            await this.#persist(entries, relations, []);

            this.#entries = entries;
            this.#relations = relations;
            this.#history = [];

            return;
        }

        const validated = validateDocument(document);

        this.#entries = validated.entries;
        this.#relations = validated.relations;
        this.#history = validated.history;
    }

    async #persist(entries, relations, history) {
        const document = {
            version: VERSION,
            entries,
            relations,
            history
        };

        const temporaryPath =
            `${this.#filePath}.${crypto.randomUUID()}.tmp`;

        try {
            await fs.writeFile(
                temporaryPath,
                JSON.stringify(document, null, 2),
                {
                    encoding: 'utf8',
                    flag: 'wx'
                }
            );

            await fs.rename(temporaryPath, this.#filePath);
        } catch (error) {
            try {
                await fs.unlink(temporaryPath);
            } catch (cleanupError) {
                if (cleanupError.code !== 'ENOENT') {
                    error.cleanupError = cleanupError;
                }
            }

            throw error;
        }
    }

    #ensureInitialized() {
        if (!this.#initialized) {
            throw new Error(
                'MemoryStore не инициализирован. Сначала вызовите initialize().'
            );
        }
    }

    #enqueue(operation) {
        this.#ensureInitialized();

        const result = this.#writeQueue.then(operation);

        this.#writeQueue = result.catch(() => {});

        return result;
    }

    async #readSnapshot() {
        this.#ensureInitialized();
        await this.#writeQueue;

        return {
            entries: this.#entries.map(cloneEntry),
            relations: this.#relations.map(cloneRelation),
            history: this.#history.map(cloneHistoryEvent)
        };
    }

    #timestamp() {
        const value = this.#clock();

        const date = value instanceof Date
            ? value
            : new Date(value);

        if (Number.isNaN(date.getTime())) {
            throw new Error('clock вернул некорректную дату.');
        }

        return date.toISOString();
    }

    #createHistoryEvent({
        entryId,
        operation,
        timestamp,
        metadata,
        before,
        after
    }) {
        const sequence = this.#history.length + 1;
        const previousHash = this.#history.length === 0
            ? GENESIS_HASH
            : this.#history[this.#history.length - 1].hash;

        const eventId = generateUniqueId(
            this.#idGenerator,
            new Set(this.#history.map(item => item.id)),
            'события истории'
        );

        const event = {
            id: eventId,
            entryId,
            operation,
            timestamp,
            actor: metadata.actor,
            source: metadata.source,
            reason: metadata.reason,
            before: cloneEntry(before),
            after: cloneEntry(after),
            sequence,
            previousHash,
            hash: ''
        };

        event.hash = calculateEventHash(event);

        return event;
    }

    async add(data, metadata) {
        rejectUnknownFields(
            data,
            new Set(['type', 'content', 'source']),
            'новой записи памяти'
        );

        const type = data.type;
        const content = requireNonEmptyString(
            data.content,
            'Содержимое записи'
        );
        const source = requireNonEmptyString(
            data.source,
            'Источник записи'
        );

        if (!ENTRY_TYPES.has(type)) {
            throw new TypeError('Некорректный тип записи памяти.');
        }

        const eventMetadata = validateMetadata(metadata);

        return this.#enqueue(async () => {
            const timestamp = this.#timestamp();

            const entryId = generateUniqueId(
                this.#idGenerator,
                new Set(this.#entries.map(item => item.id)),
                'записи'
            );

            const entry = {
                id: entryId,
                type,
                content,
                source,
                confidence: 'unverified',
                createdAt: timestamp,
                updatedAt: timestamp
            };

            const nextEntries = [...this.#entries, entry];

            const event = this.#createHistoryEvent({
                entryId: entry.id,
                operation: 'created',
                timestamp,
                metadata: eventMetadata,
                before: null,
                after: entry
            });

            const nextHistory = [...this.#history, event];

            await this.#persist(
                nextEntries,
                this.#relations,
                nextHistory
            );

            this.#entries = nextEntries;
            this.#history = nextHistory;

            return cloneEntry(entry);
        });
    }

    async get(id) {
    const normalizedId = requireNonEmptyString(id, 'ID записи');

    const { entries } = await this.#readSnapshot();

    const entry = entries.find(item => item.id === normalizedId);

    return entry ? cloneEntry(entry) : null;
}

    async list(options = {}) {
        rejectUnknownFields(
            options,
            new Set(['type', 'confidence', 'limit']),
            'параметров list'
        );

        const { entries } = await this.#readSnapshot();

        let result = entries;

        if (options.type !== undefined) {
            if (!ENTRY_TYPES.has(options.type)) {
                throw new TypeError('Некорректный тип фильтра.');
            }

            result = result.filter(
                entry => entry.type === options.type
            );
        }

        if (options.confidence !== undefined) {
            if (!CONFIDENCE_LEVELS.has(options.confidence)) {
                throw new TypeError('Некорректный фильтр confidence.');
            }

            result = result.filter(
                entry => entry.confidence === options.confidence
            );
        }

        if (options.limit !== undefined) {
            result = result.slice(0, validateLimit(options.limit));
        }

        return result.map(cloneEntry);
    }

    async search(options = {}) {
        rejectUnknownFields(
            options,
            new Set(['query', 'type', 'confidence', 'limit']),
            'параметров search'
        );

        const query = requireNonEmptyString(
            options.query,
            'Поисковый запрос'
        );

        const { entries } = await this.#readSnapshot();

        const normalizedQuery = normalizeContent(query);

        let result = entries.filter(entry => {
            const content = normalizeContent(entry.content);
            const source = normalizeContent(entry.source);

            return (
                content.includes(normalizedQuery) ||
                source.includes(normalizedQuery)
            );
        });

        if (options.type !== undefined) {
            if (!ENTRY_TYPES.has(options.type)) {
                throw new TypeError('Некорректный тип фильтра.');
            }

            result = result.filter(
                entry => entry.type === options.type
            );
        }

        if (options.confidence !== undefined) {
            if (!CONFIDENCE_LEVELS.has(options.confidence)) {
                throw new TypeError('Некорректный фильтр confidence.');
            }

            result = result.filter(
                entry => entry.confidence === options.confidence
            );
        }

        if (options.limit !== undefined) {
            result = result.slice(0, validateLimit(options.limit));
        }

        return result.map(cloneEntry);
    }

    async findDuplicates() {
        const { entries } = await this.#readSnapshot();
        const groups = new Map();

        for (const entry of entries) {
            const key = `${entry.type}\u0000${normalizeContent(entry.content)}`;

            if (!groups.has(key)) {
                groups.set(key, []);
            }

            groups.get(key).push(entry);
        }

        return [...groups.values()]
            .filter(group => group.length > 1)
            .map(group => group.map(cloneEntry));
    }

    
async update(id, changes, metadata) {
    const normalizedId = requireNonEmptyString(id, 'ID записи');

    rejectUnknownFields(
        changes,
        new Set(['type', 'content', 'source']),
        'изменений записи'
    );

    const fields = Object.keys(changes);

    if (fields.length === 0) {
        throw new TypeError('Не указаны изменения записи.');
    }

    const normalizedChanges = {};

    if (changes.type !== undefined) {
        if (!ENTRY_TYPES.has(changes.type)) {
            throw new TypeError('Некорректный тип записи.');
        }

        normalizedChanges.type = changes.type;
    }

    if (changes.content !== undefined) {
        normalizedChanges.content = requireNonEmptyString(
            changes.content,
            'Содержимое записи'
        );
    }

    if (changes.source !== undefined) {
        normalizedChanges.source = requireNonEmptyString(
            changes.source,
            'Источник записи'
        );
    }

    const eventMetadata = validateMetadata(metadata);

    return this.#enqueue(async () => {
        const index = this.#entries.findIndex(
            entry => entry.id === normalizedId
        );

        if (index === -1) {
            throw new Error(`Запись "${normalizedId}" не найдена.`);
        }

        const before = cloneEntry(this.#entries[index]);

        const after = {
            ...before,
            ...normalizedChanges,
            updatedAt: this.#timestamp()
        };

        const nextEntries = [...this.#entries];
        nextEntries[index] = after;

        const event = this.#createHistoryEvent({
            entryId: normalizedId,
            operation: 'updated',
            timestamp: after.updatedAt,
            metadata: eventMetadata,
            before,
            after
        });

        const nextHistory = [...this.#history, event];

        await this.#persist(
            nextEntries,
            this.#relations,
            nextHistory
        );

        this.#entries = nextEntries;
        this.#history = nextHistory;

        return cloneEntry(after);
    });
}


    async confirm(id, metadata) {
        return this.#changeConfidence(
            id,
            'confirmed',
            'confirmed',
            metadata
        );
    }

    async reject(id, metadata) {
        return this.#changeConfidence(
            id,
            'rejected',
            'rejected',
            metadata
        );
    }

    async #changeConfidence(id, confidence, operation, metadata) {
    const normalizedId = requireNonEmptyString(id, 'ID записи');

    const eventMetadata = validateMetadata(metadata);

    return this.#enqueue(async () => {
        const index = this.#entries.findIndex(
            entry => entry.id === normalizedId
        );

        if (index === -1) {
            throw new Error(`Запись "${normalizedId}" не найдена.`);
        }

        const before = cloneEntry(this.#entries[index]);

        if (before.confidence !== 'unverified') {
            throw new Error(
                `Нельзя выполнить ${operation}: текущий статус записи — "${before.confidence}".`
            );
        }

        const timestamp = this.#timestamp();

        const after = {
            ...before,
            confidence,
            updatedAt: timestamp
        };

        const nextEntries = [...this.#entries];
        nextEntries[index] = after;

        const event = this.#createHistoryEvent({
            entryId: normalizedId,
            operation,
            timestamp,
            metadata: eventMetadata,
            before,
            after
        });

        const nextHistory = [...this.#history, event];

        await this.#persist(
            nextEntries,
            this.#relations,
            nextHistory
        );

        this.#entries = nextEntries;
        this.#history = nextHistory;

        return cloneEntry(after);
    });
}

    async delete(id, metadata) {
    const normalizedId = requireNonEmptyString(id, 'ID записи');

    const eventMetadata = validateMetadata(metadata);

    return this.#enqueue(async () => {
        const index = this.#entries.findIndex(
            entry => entry.id === normalizedId
        );

        if (index === -1) {
            throw new Error(`Запись "${normalizedId}" не найдена.`);
        }

        const before = cloneEntry(this.#entries[index]);

        const nextEntries = this.#entries.filter(
            entry => entry.id !== normalizedId
        );

        const nextRelations = this.#relations.filter(
            relation =>
                relation.fromId !== normalizedId &&
                relation.toId !== normalizedId
        );

        const timestamp = this.#timestamp();

        const event = this.#createHistoryEvent({
            entryId: normalizedId,
            operation: 'deleted',
            timestamp,
            metadata: eventMetadata,
            before,
            after: null
        });

        const nextHistory = [...this.#history, event];

        await this.#persist(
            nextEntries,
            nextRelations,
            nextHistory
        );

        this.#entries = nextEntries;
        this.#relations = nextRelations;
        this.#history = nextHistory;

        return cloneEntry(before);
    });
}

    async getHistory(entryId, options = {}) {
    let normalizedEntryId;

    if (entryId !== undefined && entryId !== null) {
        normalizedEntryId = requireNonEmptyString(
            entryId,
            'ID записи'
        );
    }

    rejectUnknownFields(
        options,
        new Set(['limit']),
        'параметров getHistory'
    );

    const { history } = await this.#readSnapshot();

    let result = history;

    if (normalizedEntryId !== undefined) {
        result = result.filter(
            event => event.entryId === normalizedEntryId
        );
    }

    // В хранилище события идут по возрастанию sequence.
    // Для просмотра возвращаем новые события первыми.
    result = result.reverse();

    if (options.limit !== undefined) {
        result = result.slice(0, validateLimit(options.limit));
    }

    return result.map(cloneHistoryEvent);
}

    async link(fromId, toId, type, source) {
    const normalizedFromId = requireNonEmptyString(
        fromId,
        'fromId'
    );

    const normalizedToId = requireNonEmptyString(
        toId,
        'toId'
    );

    if (normalizedFromId === normalizedToId) {
        throw new Error('Нельзя связать запись с самой собой.');
    }

    if (!RELATION_TYPES.has(type)) {
        throw new TypeError('Некорректный тип связи.');
    }

    const normalizedSource = requireNonEmptyString(
        source,
        'Источник связи'
    );

    return this.#enqueue(async () => {
        const entryIds = new Set(
            this.#entries.map(entry => entry.id)
        );

        if (
            !entryIds.has(normalizedFromId) ||
            !entryIds.has(normalizedToId)
        ) {
            throw new Error(
                'Одна или обе записи для связи не найдены.'
            );
        }

        const duplicate = this.#relations.some(
            relation =>
                relation.fromId === normalizedFromId &&
                relation.toId === normalizedToId &&
                relation.type === type
        );

        if (duplicate) {
            throw new Error('Такая связь уже существует.');
        }

        const relationId = generateUniqueId(
            this.#idGenerator,
            new Set(this.#relations.map(item => item.id)),
            'связи'
        );

        const relation = {
            id: relationId,
            fromId: normalizedFromId,
            toId: normalizedToId,
            type,
            source: normalizedSource,
            createdAt: this.#timestamp()
        };

        const nextRelations = [
            ...this.#relations,
            relation
        ];

        await this.#persist(
            this.#entries,
            nextRelations,
            this.#history
        );

        this.#relations = nextRelations;

        return cloneRelation(relation);
    });
}

    async getRelations(entryId) {
    const normalizedEntryId = requireNonEmptyString(
        entryId,
        'ID записи'
    );

    const { entries, relations } = await this.#readSnapshot();

    if (!entries.some(entry => entry.id === normalizedEntryId)) {
        return null;
    }

    return relations
        .filter(
            relation =>
                relation.fromId === normalizedEntryId ||
                relation.toId === normalizedEntryId
        )
        .map(cloneRelation);
}

    async unlink(id) {
    const normalizedId = requireNonEmptyString(id, 'ID связи');

    return this.#enqueue(async () => {
        const index = this.#relations.findIndex(
            relation => relation.id === normalizedId
        );

        if (index === -1) {
            throw new Error(`Связь "${normalizedId}" не найдена.`);
        }

        const removed = this.#relations[index];

        const nextRelations = this.#relations.filter(
            relation => relation.id !== normalizedId
        );

        await this.#persist(
            this.#entries,
            nextRelations,
            this.#history
        );

        this.#relations = nextRelations;

        return cloneRelation(removed);
    });
}
}

module.exports = MemoryStore;
module.exports.MemoryStore = MemoryStore;
module.exports.VERSION = VERSION;
module.exports.GENESIS_HASH = GENESIS_HASH;






