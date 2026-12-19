
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const KnowledgeEngine = require('../src/knowledge/knowledge-engine');

function createEntry(id, confidence = 'confirmed') {
    return {
        id,
        type: 'fact',
        content: `Содержание записи ${id}`,
        source: `Источник ${id}`,
        confidence,
        createdAt: '2026-12-17T10:00:00.000Z',
        updatedAt: '2026-12-17T10:00:00.000Z'
    };
}

function createRelation(id, fromId, toId, type = 'related') {
    return {
        id,
        fromId,
        toId,
        type,
        source: 'Тестовый источник связи',
        createdAt: '2026-12-17T10:00:00.000Z'
    };
}

function createMemoryStub({
    entries = [],
    relations = []
} = {}) {
    const searches = [];

    return {
        searches,

        async search(options) {
            searches.push(options);

            return entries.filter(
                entry =>
                    entry.confidence === options.confidence &&
                    entry.content.includes(options.query)
            ).slice(0, options.limit);
        },

        async get(id) {
            return entries.find(entry => entry.id === id) || null;
        },

        async getRelations(id) {
            if (!entries.some(entry => entry.id === id)) {
                return null;
            }

            return relations.filter(
                relation =>
                    relation.fromId === id ||
                    relation.toId === id
            );
        }
    };
}

test('Конструктор требует совместимый MemoryStore', () => {
    assert.throws(
        () => new KnowledgeEngine(),
        /совместимый MemoryStore/
    );

    assert.throws(
        () => new KnowledgeEngine({ memory: {} }),
        /совместимый MemoryStore/
    );
});

test('Записи разделяются по уровням достоверности', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'unverified'),
        createEntry('3', 'rejected')
    ];

    const memory = createMemoryStub({ entries });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.knowledge.length, 1);
    assert.equal(result.uncertain.length, 1);
    assert.equal(result.excluded.length, 1);

    assert.equal(result.knowledge[0].id, '1');
    assert.equal(result.uncertain[0].id, '2');
    assert.equal(result.excluded[0].id, '3');

    assert.deepEqual(result.summary, {
        confirmed: 1,
        unverified: 1,
        rejected: 1,
        relations: 0,
        contradictions: 0
    });
});

test('Поиск выполняется отдельно для каждого уровня достоверности', async () => {
    const memory = createMemoryStub({
        entries: [createEntry('1')]
    });

    const engine = new KnowledgeEngine({ memory });

    await engine.analyze('Содержание');

    assert.deepEqual(
        memory.searches.map(item => item.confidence).sort(),
        ['confirmed', 'rejected', 'unverified']
    );
});

test('Неизвестные и неподходящие записи не попадают в результат', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'unverified'),
        createEntry('3', 'rejected')
    ];

    const memory = createMemoryStub({ entries });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Несуществующий запрос');

    assert.equal(result.knowledge.length, 0);
    assert.equal(result.uncertain.length, 0);
    assert.equal(result.excluded.length, 0);
    assert.equal(result.relations.length, 0);
});

test('Связи между активными записями собираются без дубликатов', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'unverified')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'supports')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 1);
    assert.equal(result.relations[0].id, 'relation-1');
    assert.equal(result.relations[0].from.id, '1');
    assert.equal(result.relations[0].to.id, '2');
});

test('Противоречия выделяются отдельно', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'confirmed')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'contradicts')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 1);
    assert.equal(result.contradictions.length, 1);
    assert.equal(
        result.contradictions[0].type,
        'contradicts'
    );

    assert.equal(result.summary.contradictions, 1);
});

test('Связи с отклонёнными записями не попадают в активный контекст', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'rejected')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'contradicts')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.knowledge.length, 1);
    assert.equal(result.excluded.length, 1);
    assert.equal(result.relations.length, 0);
    assert.equal(result.contradictions.length, 0);
});

test('Некорректный поисковый запрос отклоняется', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze(''),
        /Поисковый запрос должен быть непустой строкой/
    );

    await assert.rejects(
        engine.analyze('   '),
        /Поисковый запрос должен быть непустой строкой/
    );
});

test('Неизвестные параметры анализа отклоняются', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('тест', { unknown: true }),
        /Неизвестное поле/
    );
});

test('Некорректный лимит отклоняется', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('тест', { limit: 0 }),
        /Лимит должен быть целым числом/
    );

    await assert.rejects(
        engine.analyze('тест', { limit: 101 }),
        /Лимит должен быть целым числом/
    );

    await assert.rejects(
        engine.analyze('тест', { limit: 1.5 }),
        /Лимит должен быть целым числом/
    );
});

test('По умолчанию используется лимит 20', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    await engine.analyze('тест');

    assert.equal(memory.searches.length, 3);

    for (const search of memory.searches) {
        assert.equal(search.limit, 20);
    }
});

test('Пользовательский лимит передаётся в MemoryStore', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    await engine.analyze('тест', { limit: 7 });

    for (const search of memory.searches) {
        assert.equal(search.limit, 7);
    }
});


test('Связанная запись включается, даже если не совпала с запросом', async () => {
    const entries = [
        createEntry('1', 'confirmed'),
        createEntry('2', 'confirmed')
    ];

    const relations = [
        createRelation('relation-1', '1', '2')
    ];

    const memory = createMemoryStub({ entries, relations });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание записи 1');

    assert.equal(result.knowledge.length, 1);
    assert.equal(result.relations.length, 1);
    assert.equal(result.relations[0].to.id, '2');
});


test('Одинаковая связь с обеих сторон обрабатывается один раз', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relation = createRelation('relation-1', '1', '2');

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 1);
    assert.deepEqual(result.relations[0], {
        id: relation.id,
        type: relation.type,
        source: relation.source,
        from: entries[0],
        to: entries[1]
    });
});


test('Конфликтующие связи с одинаковым ID вызывают ошибку', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2'),
        createEntry('3')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'supports'),
        {
            ...createRelation('relation-1', '1', '3', 'contradicts'),
            source: 'Другой источник'
        }
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /конфликт/i
    );
});


test('Связи с разными ID сохраняются отдельно', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'supports'),
        createRelation('relation-2', '1', '2', 'supports')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 2);

    assert.deepEqual(
        result.relations.map(relation => relation.id).sort(),
        ['relation-1', 'relation-2']
    );
});


test('Связь с отсутствующей записью пропускается', async () => {
    const entries = [
        createEntry('1')
    ];

    const relations = [
        createRelation('relation-1', '1', 'missing')
    ];

    const memory = createMemoryStub({ entries, relations });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 0);
});

test('Неизвестный тип связи игнорируется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-1', '1', '2', 'unknown')
    ];

    const memory = createMemoryStub({ entries, relations });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze('Содержание');

    assert.equal(result.relations.length, 0);
});


test('Knowledge Engine не изменяет память', async () => {
    const memory = createMemoryStub({
        entries: [createEntry('1')]
    });

    let mutationCalls = 0;

    for (const method of [
        'add',
        'update',
        'confirm',
        'reject',
        'delete',
        'link',
        'unlink'
    ]) {
        memory[method] = async () => {
            mutationCalls++;
        };
    }

    const engine = new KnowledgeEngine({ memory });

    await engine.analyze('Содержание');

    assert.equal(mutationCalls, 0);
});

test('Ошибка поиска MemoryStore передаётся вызывающему коду', async () => {
    const memory = createMemoryStub();
    const expectedError = new Error('Ошибка поиска');

    memory.search = async () => {
        throw expectedError;
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        error => error === expectedError
    );
});

test('Ошибка получения связей передаётся вызывающему коду', async () => {
    const memory = createMemoryStub({
        entries: [createEntry('1')]
    });

    const expectedError = new Error('Ошибка получения связей');

    memory.getRelations = async () => {
        throw expectedError;
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        error => error === expectedError
    );
});

test('Ошибка получения записи передаётся вызывающему коду', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-1', '1', '2')
    ];

    const memory = createMemoryStub({ entries, relations });
    const expectedError = new Error('Ошибка получения записи');

    memory.get = async () => {
        throw expectedError;
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        error => error === expectedError
    );
});


test('Лимит применяется отдельно к каждой категории достоверности', async () => {
    const confidences = [
        'confirmed',
        'unverified',
        'rejected'
    ];

    const entries = confidences.flatMap(confidence =>
        Array.from(
            { length: 5 },
            (_, index) =>
                createEntry(
                    `${confidence}-${index}`,
                    confidence
                )
        )
    );

    const memory = createMemoryStub({ entries });
    const engine = new KnowledgeEngine({ memory });

    const result = await engine.analyze(
        'Содержание',
        { limit: 2 }
    );

    assert.equal(result.knowledge.length, 2);
    assert.equal(result.uncertain.length, 2);
    assert.equal(result.excluded.length, 2);

    assert.equal(
        result.knowledge.length +
        result.uncertain.length +
        result.excluded.length,
        6
    );

    assert.deepEqual(result.summary, {
        confirmed: 2,
        unverified: 2,
        rejected: 2,
        relations: 0,
        contradictions: 0
    });
});


test('Специальные объекты отклоняются как параметры анализа', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    class CustomOptions {}

    await assert.rejects(
        engine.analyze('тест', new Date()),
        /должен быть обычным объектом/
    );

    await assert.rejects(
        engine.analyze('тест', new CustomOptions()),
        /должен быть обычным объектом/
    );

    await assert.rejects(
        engine.analyze('тест', []),
        /должен быть обычным объектом/
    );
});

test('Объект без прототипа допускается как параметры анализа', async () => {
    const memory = createMemoryStub();
    const engine = new KnowledgeEngine({ memory });

    const options = Object.create(null);
    options.limit = 5;

    const result = await engine.analyze('тест', options);

    assert.equal(result.query, 'тест');

    for (const search of memory.searches) {
        assert.equal(search.limit, 5);
    }
});


test('Некорректный результат getRelations отклоняется', async () => {
    const entries = [createEntry('1')];
    const memory = createMemoryStub({ entries });

    memory.getRelations = async () => 'не массив';

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /массив/i
    );
});


test('Пустой элемент в массиве связей отклоняется', async () => {
    const entries = [createEntry('1')];
    const memory = createMemoryStub({ entries });

    memory.getRelations = async () => [null];

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /связ/i
    );
});


test('Связь без ID отклоняется', async () => {
    const entries = [createEntry('1')];
    const relation = {
        ...createRelation('relation-1', '1', '2'),
        id: ''
    };

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /ID/i
    );
});


test('Связь без поля ID отклоняется', async () => {
    const entries = [createEntry('1')];
    const relation = createRelation('relation-1', '1', '2');

    delete relation.id;

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /ID/i
    );
});

test('Связь без fromId отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relation = createRelation('relation-1', '1', '2');
    delete relation.fromId;

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /fromId/i
    );
});

test('Связь без toId отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relation = createRelation('relation-1', '1', '2');
    delete relation.toId;

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /toId/i
    );
});

test('Связь с пустым fromId отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relation = createRelation('relation-1', '1', '2');
    relation.fromId = '   ';

    const memory = createMemoryStub({
        entries,
        relations: [relation]
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /fromId/i
    );
});

test('Некорректный результат поиска отклоняется', async () => {
    const confidences = [
        'confirmed',
        'unverified',
        'rejected'
    ];

    for (const confidence of confidences) {
        const memory = createMemoryStub();

        memory.search = async options => {
            if (options.confidence === confidence) {
                return null;
            }

            return [];
        };

        const engine = new KnowledgeEngine({ memory });

        await assert.rejects(
            engine.analyze('Содержание'),
            /массив/i
        );
    }
});

test('Некорректная запись в результатах поиска отклоняется', async () => {
    const memory = createMemoryStub();

    memory.search = async options => {
        if (options.confidence === 'confirmed') {
            return [null];
        }

        return [];
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /запис/i
    );
});


test('Некорректная запись от memory.get отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-1', '1', '2')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    memory.get = async () => 'некорректная запись';

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /запис/i
    );
});

test('Связь записи с самой собой отклоняется', async () => {
    const entries = [
        createEntry('1')
    ];

    const relations = [
        createRelation('relation-self', '1', '1')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /саму с собой/
    );
});


test('Связь без source или с пустым source отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    for (const source of [undefined, '', '   ']) {
        const relation = createRelation(
            'relation-source',
            '1',
            '2'
        );

        relation.source = source;

        const memory = createMemoryStub({
            entries,
            relations: [relation]
        });

        const engine = new KnowledgeEngine({ memory });

        await assert.rejects(
            engine.analyze('Содержание'),
            /непустой строковый source/
        );
    }
});


test('Связь, не относящаяся к запрошенной записи, отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2'),
        createEntry('3')
    ];

    const relation = createRelation(
        'relation-unrelated',
        '2',
        '3'
    );

    const memory = createMemoryStub({ entries });

    // Намеренно возвращаем связь, которая не касается записи 1.
    // Это имитирует нарушение контракта MemoryStore.
    memory.getRelations = async id => {
        if (id === '1') {
            return [relation];
        }

        return null;
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание записи 1'),
        /не относящуюся к запрошенной записи/
    );
});


test('Несовпадение ID записи from с fromId связи отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-from-mismatch', '1', '2')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    memory.get = async id => {
        if (id === '1') {
            // MemoryStore запросили запись 1,
            // но намеренно возвращаем запись с другим ID.
            return createEntry('wrong-id');
        }

        return createEntry('2');
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /несовпадающим fromId/
    );
});


test('Несовпадение ID записи to с toId связи отклоняется', async () => {
    const entries = [
        createEntry('1'),
        createEntry('2')
    ];

    const relations = [
        createRelation('relation-to-mismatch', '1', '2')
    ];

    const memory = createMemoryStub({
        entries,
        relations
    });

    memory.get = async id => {
        if (id === '1') {
            return createEntry('1');
        }

        // MemoryStore запросили запись 2,
        // но намеренно возвращаем запись с другим ID.
        return createEntry('wrong-id');
    };

    const engine = new KnowledgeEngine({ memory });

    await assert.rejects(
        engine.analyze('Содержание'),
        /несовпадающим toId/
    );
});

