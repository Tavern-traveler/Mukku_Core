
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const MemoryStore = require('../src/memory/memory-store');

function eventMetadata(overrides = {}) {
    return {
        actor: 'user',
        source: 'Тесты MemoryStore',
        reason: 'Проверка работы хранилища',
        ...overrides
    };
}

async function createStore(t, options = {}) {
    const {
        initialize = true,
        ...storeOptions
    } = options;

    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'mukku-memory-')
    );

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const filePath = path.join(directory, 'store.json');

    const store = new MemoryStore({
        filePath,
        ...storeOptions
    });

    if (initialize) {
        await store.initialize();
    }

    return { store, filePath };
}

function sampleEntry(overrides = {}) {
    return {
        type: 'fact',
        content: 'Микки — личный помощник.',
        source: 'Сообщение пользователя',
        ...overrides
    };
}

test('Создание нового хранилища версии 3', async t => {
    const { store, filePath } = await createStore(t);

    await store.initialize();

    const document = JSON.parse(
        await fs.readFile(filePath, 'utf8')
    );

    assert.equal(document.version, 3);
    assert.deepEqual(document.entries, []);
    assert.deepEqual(document.relations, []);
    assert.deepEqual(document.history, []);
});

test('Повторная инициализация не повреждает данные', async t => {
    const { store } = await createStore(t);

    await store.initialize();
    await store.initialize();

    assert.deepEqual(await store.list(), []);
});

test('Добавление записи', async t => {
    const { store } = await createStore(t);

    const entry = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    assert.equal(entry.type, 'fact');
    assert.equal(entry.content, 'Микки — личный помощник.');
    assert.equal(entry.source, 'Сообщение пользователя');
    assert.equal(entry.confidence, 'unverified');

    assert.ok(entry.id);
    assert.ok(entry.createdAt);
    assert.ok(entry.updatedAt);
});

test('Сохранение и повторная загрузка записи', async t => {
    const { store, filePath } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    const secondStore = new MemoryStore({ filePath });

    await secondStore.initialize();

    assert.deepEqual(
        await secondStore.get(created.id),
        created
    );
});

test('Добавление сразу с подтверждённым статусом запрещено', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            {
                ...sampleEntry(),
                confidence: 'confirmed'
            },
            eventMetadata()
        ),
        /Неизвестное поле/
    );
});

test('Запрет некорректного типа записи', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            sampleEntry({ type: 'unknown' }),
            eventMetadata()
        ),
        /тип записи/
    );
});

test('Запрет пустого содержимого', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            sampleEntry({ content: '   ' }),
            eventMetadata()
        ),
        /Содержимое записи/
    );
});

test('Запрет отсутствующего источника записи', async t => {
    const { store } = await createStore(t);

    const entry = sampleEntry();
    delete entry.source;

    await assert.rejects(
        store.add(entry, eventMetadata()),
        /Источник записи/
    );
});

test('Метаданные события обязательны', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(sampleEntry()),
        /метаданных события/
    );
});

test('Причина события не может быть пустой', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            sampleEntry(),
            eventMetadata({ reason: '   ' })
        ),
        /Причина события/
    );
});

test('Источник события не может быть пустым', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            sampleEntry(),
            eventMetadata({ source: '' })
        ),
        /Источник события/
    );
});

test('Некорректный автор события отклоняется', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.add(
            sampleEntry(),
            eventMetadata({ actor: 'unknown-person' })
        ),
        /actor/
    );
});

test('Получение записи по ID', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    assert.deepEqual(
        await store.get(created.id),
        created
    );
});

test('Отсутствующая запись возвращает null при get', async t => {
    const { store } = await createStore(t);

    assert.equal(
        await store.get('missing-id'),
        null
    );
});

test('Изменение записи', async t => {
    let timestamp = 1700000000000;

    const { store } = await createStore(t, {
        clock: () => new Date(timestamp += 1000)
    });

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    const updated = await store.update(
        created.id,
        { content: 'Обновлённое содержимое.' },
        eventMetadata({ reason: 'Исправление содержимого' })
    );

    assert.equal(
        updated.content,
        'Обновлённое содержимое.'
    );

    assert.equal(updated.id, created.id);
    assert.equal(updated.createdAt, created.createdAt);

    assert.notEqual(
        updated.updatedAt,
        created.updatedAt
    );
});

test('Запрет пустого обновления', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    await assert.rejects(
        store.update(
            created.id,
            {},
            eventMetadata()
        ),
        /изменения/
    );
});

test('Запрет изменения неизвестных полей', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    await assert.rejects(
        store.update(
            created.id,
            { id: 'another-id' },
            eventMetadata()
        ),
        /Неизвестное поле/
    );
});

test('Изменение confidence через update запрещено', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    await assert.rejects(
        store.update(
            created.id,
            { confidence: 'confirmed' },
            eventMetadata()
        ),
        /Неизвестное поле/
    );
});

test('Изменение отсутствующей записи завершается ошибкой', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.update(
            'missing-id',
            { content: 'Новое содержимое' },
            eventMetadata()
        ),
        /не найдена/
    );
});

test('Удаление записи', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    const deleted = await store.delete(
        created.id,
        eventMetadata({ reason: 'Удаление тестовой записи' })
    );

    assert.equal(deleted.id, created.id);
    assert.equal(await store.get(created.id), null);
});

test('Удаление отсутствующей записи завершается ошибкой', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.delete('missing-id', eventMetadata()),
        /не найдена/
    );
});

test('Фильтрация записей по типу', async t => {
    const { store } = await createStore(t);

    await store.add(sampleEntry(), eventMetadata());

    await store.add(
        sampleEntry({
            type: 'project',
            content: 'Проект Микки.'
        }),
        eventMetadata()
    );

    const result = await store.list({
        type: 'project'
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'project');
});

test('Фильтрация по уровню подтверждения', async t => {
    const { store } = await createStore(t);

    const unverified = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    const confirmed = await store.add(
        sampleEntry({ content: 'Подтверждённая запись.' }),
        eventMetadata()
    );

    await store.confirm(
        confirmed.id,
        eventMetadata({ reason: 'Проверено' })
    );

    const result = await store.list({
        confidence: 'confirmed'
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].id, confirmed.id);
    assert.notEqual(result[0].id, unverified.id);
});

test('Фильтрация отклонённых записей', async t => {
    const { store } = await createStore(t);

    const entry = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    await store.reject(
        entry.id,
        eventMetadata({ reason: 'Информация опровергнута' })
    );

    const result = await store.list({
        confidence: 'rejected'
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].id, entry.id);
});

test('Поиск не зависит от регистра', async t => {
    const { store } = await createStore(t);

    await store.add(
        sampleEntry({
            content: 'Микки изучает программирование.'
        }),
        eventMetadata()
    );

    const result = await store.search({
        query: 'МИККИ'
    });

    assert.equal(result.length, 1);
});

test('Поиск учитывает источник записи', async t => {
    const { store } = await createStore(t);

    await store.add(
        sampleEntry({
            source: 'Документация проекта'
        }),
        eventMetadata()
    );

    const result = await store.search({
        query: 'документация'
    });

    assert.equal(result.length, 1);
});

test('Ограничение количества результатов', async t => {
    const { store } = await createStore(t);

    for (let i = 0; i < 5; i++) {
        await store.add(
            sampleEntry({ content: `Запись ${i}` }),
            eventMetadata()
        );
    }

    const result = await store.list({
        limit: 2
    });

    assert.equal(result.length, 2);
});

test('Некорректный лимит отклоняется', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.list({ limit: 101 }),
        /Лимит/
    );
});

test('Поиск отклоняет неизвестные параметры', async t => {
    const { store } = await createStore(t);

    await assert.rejects(
        store.search({
            query: 'текст',
            unexpected: true
        }),
        /Неизвестное поле/
    );
});

test('Возвращаемая запись не изменяет внутреннее состояние', async t => {
    const { store } = await createStore(t);

    const created = await store.add(
        sampleEntry(),
        eventMetadata()
    );

    created.content = 'Подмена данных';

    const stored = await store.get(created.id);

    assert.equal(
        stored.content,
        'Микки — личный помощник.'
    );
});

test('Параллельное добавление не теряет записи', async t => {
    const { store } = await createStore(t);

    await Promise.all(
        Array.from({ length: 20 }, (_, index) => (
            store.add(
                sampleEntry({ content: `Запись ${index}` }),
                eventMetadata({ reason: `Добавление записи ${index}` })
            )
        ))
    );

    const entries = await store.list({
        limit: 100
    });

    assert.equal(entries.length, 20);

    const history = await store.getHistory(undefined, {
        limit: 100
    });

    assert.equal(history.length, 20);
});

test('Повреждённый JSON не перезаписывается', async t => {
    const { store, filePath } = await createStore(t, {
        initialize: false
    });

    const damagedData = '{broken json';

    await fs.writeFile(filePath, damagedData, 'utf8');

    await assert.rejects(
        store.initialize(),
        /некорректный JSON/
    );

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        damagedData
    );
});

test('Неподдерживаемая версия файла отклоняется', async t => {
    const { store, filePath } = await createStore(t, {
        initialize: false
    });

    await fs.writeFile(
        filePath,
        JSON.stringify({
            version: 999,
            entries: [],
            relations: [],
            history: []
        }),
        'utf8'
    );

    await assert.rejects(
        store.initialize(),
        /версия/
    );
});

test('Повторяющиеся ID записей в файле памяти отклоняются', async t => {
    const { store, filePath } = await createStore(t, {
        initialize: false
    });

    const entry = {
        id: 'duplicate',
        type: 'fact',
        content: 'Тест',
        source: 'Тест',
        confidence: 'confirmed',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    await fs.writeFile(
        filePath,
        JSON.stringify({
            version: 3,
            entries: [entry, entry],
            relations: [],
            history: []
        }),
        'utf8'
    );

    await assert.rejects(
        store.initialize(),
        /Повторяющийся ID записи/
    );
});


test('Изменение памяти до initialize запрещено и не меняет файл', async t => {
    const { store, filePath } = await createStore(t, {
        initialize: false
    });

    const originalDocument = {
        version: 3,
        entries: [],
        relations: [],
        history: []
    };

    // Имитируем уже существующее хранилище.
    originalDocument.entries.push({
        id: 'existing-entry',
        type: 'fact',
        content: 'Существующая запись.',
        source: 'Тест',
        confidence: 'confirmed',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    });

    const originalData = JSON.stringify(originalDocument, null, 2);

    await fs.writeFile(filePath, originalData, 'utf8');

    const entryId = 'existing-entry';

    const operations = [
        () => store.add(sampleEntry(), eventMetadata()),

        () => store.update(
            entryId,
            { content: 'Новое содержимое.' },
            eventMetadata()
        ),

        () => store.confirm(entryId, eventMetadata()),

        () => store.reject(entryId, eventMetadata()),

        () => store.delete(entryId, eventMetadata()),

        () => store.link(
            entryId,
            'another-entry',
            'related',
            'Тест'
        ),

        () => store.unlink('existing-relation')
    ];

    for (const operation of operations) {
        await assert.rejects(
            operation(),
            /не инициализирован/
        );
    }

    assert.equal(
        await fs.readFile(filePath, 'utf8'),
        originalData
    );
});


function createIdGenerator(ids) {
    let index = 0;

    return () => {
        if (index >= ids.length) {
            throw new Error('Закончились тестовые ID.');
        }

        return ids[index++];
    };
}

test('Повторяющийся ID новой записи отклоняется без изменения файла', async t => {
    const idGenerator = createIdGenerator([
        'entry-1',
        'event-1',
        'entry-1'
    ]);

    const { store, filePath } = await createStore(t, {
        idGenerator
    });

    await store.add(
        {
            type: 'fact',
            content: 'Первая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const fileBefore = await fs.readFile(filePath, 'utf8');

    await assert.rejects(
        store.add(
            {
                type: 'fact',
                content: 'Вторая запись',
                source: 'Тест'
            },
            eventMetadata()
        ),
        /повторяющийся ID записи/
    );

    const fileAfter = await fs.readFile(filePath, 'utf8');

    assert.equal(fileAfter, fileBefore);
});

test('Повторяющийся ID события истории отклоняется без изменения файла', async t => {
    const idGenerator = createIdGenerator([
        'entry-1',
        'event-1',
        'entry-2',
        'event-1'
    ]);

    const { store, filePath } = await createStore(t, {
        idGenerator
    });

    await store.add(
        {
            type: 'fact',
            content: 'Первая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const fileBefore = await fs.readFile(filePath, 'utf8');

    await assert.rejects(
        store.add(
            {
                type: 'fact',
                content: 'Вторая запись',
                source: 'Тест'
            },
            eventMetadata()
        ),
        /повторяющийся ID события истории/
    );

    const fileAfter = await fs.readFile(filePath, 'utf8');

    assert.equal(fileAfter, fileBefore);
});

test('Повторяющийся ID связи отклоняется без изменения файла', async t => {
    const idGenerator = createIdGenerator([
        'entry-1',
        'event-1',
        'entry-2',
        'event-2',
        'entry-3',
        'event-3',
        'relation-1',
        'relation-1'
    ]);

    const { store, filePath } = await createStore(t, {
        idGenerator
    });

    const first = await store.add(
        {
            type: 'fact',
            content: 'Первая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const second = await store.add(
        {
            type: 'fact',
            content: 'Вторая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const third = await store.add(
        {
            type: 'fact',
            content: 'Третья запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    await store.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    const fileBefore = await fs.readFile(filePath, 'utf8');

    await assert.rejects(
        store.link(
            first.id,
            third.id,
            'related',
            'Тест'
        ),
        /повторяющийся ID связи/
    );

    const fileAfter = await fs.readFile(filePath, 'utf8');

    assert.equal(fileAfter, fileBefore);
});

test('get находит запись по ID с пробелами по краям', async t => {
    const { store } = await createStore(t);

    const entry = await store.add(
        {
            type: 'fact',
            content: 'Тест нормализации ID',
            source: 'Тест'
        },
        eventMetadata()
    );

    const result = await store.get(`  ${entry.id}  `);

    assert.equal(result.id, entry.id);
});

test('update использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const entry = await store.add(
        {
            type: 'fact',
            content: 'Исходное содержимое',
            source: 'Тест'
        },
        eventMetadata()
    );

    const result = await store.update(
        `  ${entry.id}  `,
        { content: 'Новое содержимое' },
        eventMetadata()
    );

    assert.equal(result.content, 'Новое содержимое');
});

test('delete использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const entry = await store.add(
        {
            type: 'fact',
            content: 'Запись для удаления',
            source: 'Тест'
        },
        eventMetadata()
    );

    const result = await store.delete(
        `  ${entry.id}  `,
        eventMetadata()
    );

    assert.equal(result.id, entry.id);
    assert.equal(await store.get(entry.id), null);
});

test('link использует нормализованные ID записей', async t => {
    const { store } = await createStore(t);

    const first = await store.add(
        {
            type: 'fact',
            content: 'Первая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const second = await store.add(
        {
            type: 'fact',
            content: 'Вторая запись',
            source: 'Тест'
        },
        eventMetadata()
    );

    const relation = await store.link(
        ` ${first.id} `,
        ` ${second.id} `,
        'related',
        'Тест'
    );

    assert.equal(relation.fromId, first.id);
    assert.equal(relation.toId, second.id);
});

test('confirm использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const entry = await store.add({
        type: 'fact',
        content: 'Проверка нормализации confirm',
        source: 'Тест'
    }, eventMetadata());

    const confirmed = await store.confirm(
        `  ${entry.id}  `,
        eventMetadata()
    );

    assert.equal(confirmed.id, entry.id);
    assert.equal(confirmed.confidence, 'confirmed');

    const history = await store.getHistory(entry.id);

    assert.equal(history[0].entryId, entry.id);
    assert.equal(history[0].operation, 'confirmed');
});

test('reject использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const entry = await store.add({
        type: 'fact',
        content: 'Проверка нормализации reject',
        source: 'Тест'
    }, eventMetadata());

    const rejected = await store.reject(
        `  ${entry.id}  `,
        eventMetadata()
    );

    assert.equal(rejected.id, entry.id);
    assert.equal(rejected.confidence, 'rejected');

    const history = await store.getHistory(entry.id);

    assert.equal(history[0].entryId, entry.id);
    assert.equal(history[0].operation, 'rejected');
});

test('getHistory использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const entry = await store.add({
        type: 'fact',
        content: 'Проверка нормализации getHistory',
        source: 'Тест'
    }, eventMetadata());

    await store.update(
        entry.id,
        { content: 'Обновлённая запись' },
        eventMetadata()
    );

    const history = await store.getHistory(
        `  ${entry.id}  `
    );

    assert.equal(history.length, 2);

    assert.ok(
        history.every(event => event.entryId === entry.id)
    );
});

test('getRelations использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const first = await store.add({
        type: 'fact',
        content: 'Первая запись для getRelations',
        source: 'Тест'
    }, eventMetadata());

    const second = await store.add({
        type: 'fact',
        content: 'Вторая запись для getRelations',
        source: 'Тест'
    }, eventMetadata());

    const relation = await store.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    const relations = await store.getRelations(
        `  ${first.id}  `
    );

    assert.equal(relations.length, 1);
    assert.equal(relations[0].id, relation.id);
});

test('unlink использует нормализованный ID', async t => {
    const { store } = await createStore(t);

    const first = await store.add({
        type: 'fact',
        content: 'Первая запись для unlink',
        source: 'Тест'
    }, eventMetadata());

    const second = await store.add({
        type: 'fact',
        content: 'Вторая запись для unlink',
        source: 'Тест'
    }, eventMetadata());

    const relation = await store.link(
        first.id,
        second.id,
        'related',
        'Тест'
    );

    const removed = await store.unlink(
        `  ${relation.id}  `
    );

    assert.equal(removed.id, relation.id);

    const relations = await store.getRelations(first.id);

    assert.deepEqual(relations, []);
});