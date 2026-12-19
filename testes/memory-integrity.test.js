
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const MemoryStore = require('../src/memory/memory-store');

const GENESIS_HASH = '0'.repeat(64);

function eventMetadata(overrides = {}) {
    return {
        actor: 'user',
        source: 'Тесты целостности',
        reason: 'Проверка целостности памяти',
        ...overrides
    };
}

async function createEnvironment(t) {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-memory-integrity-')
    );

    const filePath = path.join(directory, 'store.json');

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const memory = new MemoryStore({ filePath });

    await memory.initialize();

    return { memory, filePath };
}

async function addEntry(memory, content, type = 'fact') {
    return memory.add(
        {
            type,
            content,
            source: 'Тест'
        },
        eventMetadata()
    );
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

function calculateEventHash(event) {
    const { hash, ...eventWithoutHash } = event;

    return crypto
        .createHash('sha256')
        .update(
            JSON.stringify(canonicalize(eventWithoutHash)),
            'utf8'
        )
        .digest('hex');
}

test('миграция версии 1 в версию 3 сохраняет записи', async t => {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-memory-migration-')
    );

    const filePath = path.join(directory, 'store.json');

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const legacyEntry = {
        id: 'legacy-1',
        type: 'fact',
        content: 'Старая запись.',
        source: 'Старое хранилище',
        confidence: 'unverified',
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z'
    };

    await fs.writeFile(
        filePath,
        JSON.stringify({
            version: 1,
            entries: [legacyEntry]
        }),
        'utf8'
    );

    const memory = new MemoryStore({ filePath });

    await memory.initialize();

    assert.deepEqual(
        await memory.get('legacy-1'),
        legacyEntry
    );

    const migrated = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    assert.equal(migrated.version, 3);
    assert.deepEqual(migrated.entries, [legacyEntry]);
    assert.deepEqual(migrated.relations, []);
    assert.deepEqual(migrated.history, []);
});

test('миграция версии 2 в версию 3 сохраняет записи и связи', async t => {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-memory-migration-v2-')
    );

    const filePath = path.join(directory, 'store.json');

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const timestamp = '2026-01-01T10:00:00.000Z';

    const entries = [
        {
            id: 'legacy-1',
            type: 'fact',
            content: 'Первая старая запись.',
            source: 'Старое хранилище',
            confidence: 'unverified',
            createdAt: timestamp,
            updatedAt: timestamp
        },
        {
            id: 'legacy-2',
            type: 'note',
            content: 'Вторая старая запись.',
            source: 'Старое хранилище',
            confidence: 'confirmed',
            createdAt: timestamp,
            updatedAt: timestamp
        }
    ];

    const relations = [
        {
            id: 'relation-1',
            fromId: 'legacy-1',
            toId: 'legacy-2',
            type: 'related',
            source: 'Старое хранилище',
            createdAt: timestamp
        }
    ];

    await fs.writeFile(
        filePath,
        JSON.stringify({
            version: 2,
            entries,
            relations
        }),
        'utf8'
    );

    const memory = new MemoryStore({ filePath });

    await memory.initialize();

    const migrated = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    assert.equal(migrated.version, 3);
    assert.deepEqual(migrated.entries, entries);
    assert.deepEqual(migrated.relations, relations);
    assert.deepEqual(migrated.history, []);

    assert.deepEqual(
        await memory.get('legacy-1'),
        entries[0]
    );

    assert.deepEqual(
        await memory.getRelations('legacy-1'),
        relations
    );
});

test('миграция не создаёт выдуманные исторические события', async t => {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-memory-empty-history-')
    );

    const filePath = path.join(directory, 'store.json');

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const timestamp = '2026-01-01T10:00:00.000Z';

    const entry = {
        id: 'legacy-1',
        type: 'fact',
        content: 'Старая запись.',
        source: 'Старое хранилище',
        confidence: 'unverified',
        createdAt: timestamp,
        updatedAt: timestamp
    };

    await fs.writeFile(
        filePath,
        JSON.stringify({
            version: 1,
            entries: [entry]
        }),
        'utf8'
    );

    const memory = new MemoryStore({ filePath });

    await memory.initialize();

    assert.deepEqual(
        await memory.getHistory('legacy-1'),
        []
    );
});

test('повреждённая версия 1 не перезаписывается', async t => {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-memory-bad-migration-')
    );

    const filePath = path.join(directory, 'store.json');
    const original = '{"version":1,"entries":"broken"}';

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    await fs.writeFile(filePath, original, 'utf8');

    const memory = new MemoryStore({ filePath });

    await assert.rejects(
        memory.initialize(),
        /entries/
    );

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        original
    );
});

test('поиск дубликатов учитывает регистр и пробелы', async t => {
    const { memory } = await createEnvironment(t);

    await addEntry(
        memory,
        'Микки получил собственную систему памяти.'
    );

    await addEntry(
        memory,
        '  МИККИ   ПОЛУЧИЛ СОБСТВЕННУЮ СИСТЕМУ ПАМЯТИ.  '
    );

    const duplicates = await memory.findDuplicates();

    assert.equal(duplicates.length, 1);
    assert.equal(duplicates[0].length, 2);
});

test('поиск дубликатов не объединяет записи разных типов', async t => {
    const { memory } = await createEnvironment(t);

    await addEntry(
        memory,
        'Микки получил систему памяти.',
        'fact'
    );

    await addEntry(
        memory,
        'Микки получил систему памяти.',
        'note'
    );

    const duplicates = await memory.findDuplicates();

    assert.equal(duplicates.length, 0);
});

test('поиск дубликатов не изменяет хранилище', async t => {
    const { memory } = await createEnvironment(t);

    const original = await addEntry(
        memory,
        'Одна запись.'
    );

    await addEntry(memory, 'Одна запись.');

    await memory.findDuplicates();

    const entries = await memory.list();

    assert.equal(entries.length, 2);
    assert.equal(entries[0].id, original.id);
});

test('создание связи между существующими записями', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая запись.');
    const second = await addEntry(memory, 'Вторая запись.');

    const relation = await memory.link(
        first.id,
        second.id,
        'related',
        'Пользователь'
    );

    assert.equal(relation.fromId, first.id);
    assert.equal(relation.toId, second.id);
    assert.equal(relation.type, 'related');
    assert.equal(relation.source, 'Пользователь');
});

test('поддерживаются все типы отношений', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Запись A.');
    const second = await addEntry(memory, 'Запись B.');

    for (const type of ['related', 'supports', 'contradicts']) {
        await memory.link(
            first.id,
            second.id,
            type,
            'Тест'
        );
    }

    const relations = await memory.getRelations(first.id);

    assert.deepEqual(
        relations.map(relation => relation.type).sort(),
        ['contradicts', 'related', 'supports']
    );
});

test('запрещено связывать запись саму с собой', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Одна запись.');

    await assert.rejects(
        memory.link(
            entry.id,
            entry.id,
            'related',
            'Тест'
        ),
        /самой собой/
    );
});

test('запрещено создавать связь с отсутствующей записью', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Существующая запись.');

    await assert.rejects(
        memory.link(
            entry.id,
            'missing-entry',
            'related',
            'Тест'
        ),
        /не найдены/
    );
});

test('повторная идентичная связь запрещена', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая.');
    const second = await addEntry(memory, 'Вторая.');

    const data = [
        first.id,
        second.id,
        'supports',
        'Тест'
    ];

    await memory.link(...data);

    await assert.rejects(
        memory.link(...data),
        /уже существует/
    );
});

test('связь доступна с обеих сторон', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая.');
    const second = await addEntry(memory, 'Вторая.');

    await memory.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    assert.equal(
        (await memory.getRelations(first.id)).length,
        1
    );

    assert.equal(
        (await memory.getRelations(second.id)).length,
        1
    );
});

test('удаление записи удаляет связанные отношения', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая.');
    const second = await addEntry(memory, 'Вторая.');
    const third = await addEntry(memory, 'Третья.');

    await memory.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    await memory.link(
        third.id,
        first.id,
        'supports',
        'Тест'
    );

    await memory.delete(
        first.id,
        eventMetadata({ reason: 'Удаление тестовой записи' })
    );

    assert.deepEqual(
        await memory.getRelations(second.id),
        []
    );

    assert.deepEqual(
        await memory.getRelations(third.id),
        []
    );
});

test('удаление связи не удаляет сами записи', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая.');
    const second = await addEntry(memory, 'Вторая.');

    const relation = await memory.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    const removed = await memory.unlink(relation.id);

    assert.equal(removed.id, relation.id);
    assert.ok(await memory.get(first.id));
    assert.ok(await memory.get(second.id));
    assert.deepEqual(
        await memory.getRelations(first.id),
        []
    );
});

test('связи сохраняются после повторной инициализации', async t => {
    const { memory, filePath } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая.');
    const second = await addEntry(memory, 'Вторая.');

    const relation = await memory.link(
        first.id,
        second.id,
        'contradicts',
        'Проверка'
    );

    const reloaded = new MemoryStore({ filePath });

    await reloaded.initialize();

    const relations = await reloaded.getRelations(first.id);

    assert.equal(relations.length, 1);
    assert.equal(relations[0].id, relation.id);
    assert.equal(relations[0].type, 'contradicts');
});

test('list отклоняет неизвестные параметры', async t => {
    const { memory } = await createEnvironment(t);

    await assert.rejects(
        memory.list({ unexpected: true }),
        /Неизвестное поле/
    );
});

test('search отклоняет неизвестные параметры', async t => {
    const { memory } = await createEnvironment(t);

    await assert.rejects(
        memory.search({
            query: 'текст',
            unexpected: true
        }),
        /Неизвестное поле/
    );
});

test('создание записи добавляет событие в историю', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Новая запись.');

    const history = await memory.getHistory(entry.id);

    assert.equal(history.length, 1);
    assert.equal(history[0].entryId, entry.id);
    assert.equal(history[0].operation, 'created');
    assert.equal(history[0].actor, 'user');
    assert.equal(history[0].source, 'Тесты целостности');
    assert.equal(history[0].reason, 'Проверка целостности памяти');
    assert.equal(history[0].before, null);
    assert.deepEqual(history[0].after, entry);
    assert.equal(history[0].sequence, 1);
    assert.equal(history[0].previousHash, GENESIS_HASH);
    assert.match(history[0].hash, /^[a-f0-9]{64}$/);
});

test('изменение записи сохраняет снимки до и после', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Исходный текст.');

    const updated = await memory.update(
        entry.id,
        { content: 'Новый текст.' },
        eventMetadata({ reason: 'Исправление текста' })
    );

    const history = await memory.getHistory(entry.id);

    assert.equal(history.length, 2);

    const updateEvent = history[0];

    assert.equal(updateEvent.operation, 'updated');
    assert.equal(updateEvent.before.content, 'Исходный текст.');
    assert.equal(updateEvent.after.content, 'Новый текст.');
    assert.equal(updateEvent.reason, 'Исправление текста');
    assert.deepEqual(updateEvent.after, updated);
});

test('подтверждение записи создаёт отдельное событие', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Проверяемая запись.');

    await memory.confirm(
        entry.id,
        eventMetadata({ reason: 'Факт проверен' })
    );

    const history = await memory.getHistory(entry.id);

    assert.equal(history.length, 2);
    assert.equal(history[0].operation, 'confirmed');
    assert.equal(history[0].before.confidence, 'unverified');
    assert.equal(history[0].after.confidence, 'confirmed');
});

test('отклонение записи создаёт отдельное событие', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Непроверенная запись.');

    await memory.reject(
        entry.id,
        eventMetadata({ reason: 'Информация опровергнута' })
    );

    const history = await memory.getHistory(entry.id);

    assert.equal(history.length, 2);
    assert.equal(history[0].operation, 'rejected');
    assert.equal(history[0].before.confidence, 'unverified');
    assert.equal(history[0].after.confidence, 'rejected');
});

test('повторное подтверждение записи запрещено', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Проверяемая запись.');

    await memory.confirm(
        entry.id,
        eventMetadata()
    );

    await assert.rejects(
        memory.confirm(
            entry.id,
            eventMetadata()
        ),
        /текущий статус/
    );
});

test('отклонение уже подтверждённой записи запрещено', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Проверяемая запись.');

    await memory.confirm(
        entry.id,
        eventMetadata()
    );

    await assert.rejects(
        memory.reject(
            entry.id,
            eventMetadata()
        ),
        /текущий статус/
    );
});

test('удаление сохраняет событие в истории', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Удаляемая запись.');

    await memory.delete(
        entry.id,
        eventMetadata({ reason: 'Удаление по запросу' })
    );

    assert.equal(await memory.get(entry.id), null);

    const history = await memory.getHistory(entry.id);

    assert.equal(history.length, 2);
    assert.equal(history[0].operation, 'deleted');
    assert.deepEqual(history[0].before, entry);
    assert.equal(history[0].after, null);
    assert.equal(history[0].reason, 'Удаление по запросу');
});

test('история возвращается от новых событий к старым', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Исходная запись.');

    await memory.update(
        entry.id,
        { content: 'Изменённая запись.' },
        eventMetadata()
    );

    await memory.confirm(
        entry.id,
        eventMetadata()
    );

    const history = await memory.getHistory(entry.id);

    assert.deepEqual(
        history.map(event => event.operation),
        ['confirmed', 'updated', 'created']
    );

    assert.deepEqual(
        history.map(event => event.sequence),
        [3, 2, 1]
    );
});

test('история поддерживает фильтрацию по записи', async t => {
    const { memory } = await createEnvironment(t);

    const first = await addEntry(memory, 'Первая запись.');
    const second = await addEntry(memory, 'Вторая запись.');

    const history = await memory.getHistory(first.id);

    assert.equal(history.length, 1);
    assert.equal(history[0].entryId, first.id);
    assert.notEqual(history[0].entryId, second.id);
});

test('история поддерживает ограничение количества событий', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Запись.');

    for (let index = 0; index < 4; index += 1) {
        await memory.update(
            entry.id,
            { content: `Изменение ${index}` },
            eventMetadata()
        );
    }

    const history = await memory.getHistory(entry.id, {
        limit: 2
    });

    assert.equal(history.length, 2);
    assert.equal(history[0].sequence, 5);
    assert.equal(history[1].sequence, 4);
});

test('цепочка хешей связана последовательными событиями', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Запись.');

    await memory.update(
        entry.id,
        { content: 'Изменение.' },
        eventMetadata()
    );

    await memory.confirm(
        entry.id,
        eventMetadata()
    );

    const history = await memory.getHistory();

    const chronological = [...history].reverse();

    assert.equal(chronological[0].previousHash, GENESIS_HASH);

    for (let index = 1; index < chronological.length; index += 1) {
        assert.equal(
            chronological[index].previousHash,
            chronological[index - 1].hash
        );
    }
});

test('хеш каждого события можно независимо пересчитать', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Запись.');

    await memory.update(
        entry.id,
        { content: 'Изменение.' },
        eventMetadata()
    );

    const history = await memory.getHistory();

    for (const event of history) {
        assert.equal(
            event.hash,
            calculateEventHash(event)
        );
    }
});

test('история сохраняется после повторной загрузки', async t => {
    const { memory, filePath } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Запись.');

    await memory.update(
        entry.id,
        { content: 'Обновлённая запись.' },
        eventMetadata()
    );

    const originalHistory = await memory.getHistory();

    const reloaded = new MemoryStore({ filePath });

    await reloaded.initialize();

    assert.deepEqual(
        await reloaded.getHistory(),
        originalHistory
    );
});

test('изменение содержимого события обнаруживается при загрузке', async t => {
    const { memory, filePath } = await createEnvironment(t);

    await addEntry(memory, 'Запись.');

    const document = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    document.history[0].reason = 'Подменённая причина';

    const tamperedData = JSON.stringify(document, null, 2);

    await fs.writeFile(filePath, tamperedData, 'utf8');

    const reloaded = new MemoryStore({ filePath });

    await assert.rejects(
        reloaded.initialize(),
        /хеша истории/
    );

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        tamperedData
    );
});

test('нарушение previousHash обнаруживается при загрузке', async t => {
    const { memory, filePath } = await createEnvironment(t);

    await addEntry(memory, 'Первая запись.');
    await addEntry(memory, 'Вторая запись.');

    const document = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    document.history[1].previousHash = GENESIS_HASH;

    const tamperedData = JSON.stringify(document, null, 2);

    await fs.writeFile(filePath, tamperedData, 'utf8');

    const reloaded = new MemoryStore({ filePath });

    await assert.rejects(
        reloaded.initialize(),
        /цепочка истории/
    );

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        tamperedData
    );
});

test('нарушение sequence обнаруживается при загрузке', async t => {
    const { memory, filePath } = await createEnvironment(t);

    await addEntry(memory, 'Первая запись.');
    await addEntry(memory, 'Вторая запись.');

    const document = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    document.history[1].sequence = 5;

    const tamperedData = JSON.stringify(document, null, 2);

    await fs.writeFile(filePath, tamperedData, 'utf8');

    const reloaded = new MemoryStore({ filePath });

    await assert.rejects(
        reloaded.initialize(),
        /последовательность истории/
    );

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        tamperedData
    );
});

test('повторяющиеся ID событий отклоняются', async t => {
    const { memory, filePath } = await createEnvironment(t);

    await addEntry(memory, 'Первая запись.');
    await addEntry(memory, 'Вторая запись.');

    const document = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    document.history[1].id = document.history[0].id;

    // Пересчитываем хеш, чтобы тест проверял именно дублирование ID.
    document.history[1].hash = calculateEventHash(
        document.history[1]
    );

    const tamperedData = JSON.stringify(document, null, 2);

    await fs.writeFile(filePath, tamperedData, 'utf8');

    const reloaded = new MemoryStore({ filePath });

    await assert.rejects(
        reloaded.initialize(),
        /повторяющийся ID события/
    );
});

test('возвращённая история не изменяет внутреннее состояние', async t => {
    const { memory } = await createEnvironment(t);

    const entry = await addEntry(memory, 'Запись.');

    const history = await memory.getHistory(entry.id);

    history[0].reason = 'Подмена';
    history[0].after.content = 'Подменённое содержимое';

    const storedHistory = await memory.getHistory(entry.id);

    assert.equal(
        storedHistory[0].reason,
        'Проверка целостности памяти'
    );

    assert.equal(
        storedHistory[0].after.content,
        'Запись.'
    );
});
