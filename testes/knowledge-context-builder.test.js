
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const KnowledgeContextBuilder = require(
    '../src/knowledge/knowledge-context-builder'
);

function createEntry(id, confidence = 'confirmed') {
    return {
        id,
        type: 'fact',
        content: `Содержание записи ${id}`,
        source: `Источник ${id}`,
        confidence,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
    };
}

function createRelation(id, type, from, to) {
    return {
        id,
        type,
        source: `Источник связи ${id}`,
        from,
        to
    };
}

function createAnalysis(overrides = {}) {
    return {
        query: 'тестовый запрос',
        knowledge: [
            createEntry('1', 'confirmed')
        ],
        uncertain: [
            createEntry('2', 'unverified')
        ],
        excluded: [],
        relations: [],
        contradictions: [],
        summary: {
            confirmed: 1,
            unverified: 1,
            rejected: 0,
            relations: 0,
            contradictions: 0
        },
        ...overrides
    };
}

function createBuilder() {
    return new KnowledgeContextBuilder();
}

test('Подтверждённые и неподтверждённые записи разделяются', () => {
    const result = createBuilder().build(createAnalysis());

    assert.equal(result.known.length, 1);
    assert.equal(result.uncertain.length, 1);

    assert.equal(result.known[0].confidence, 'confirmed');
    assert.equal(result.uncertain[0].confidence, 'unverified');
});

test('Отклонённые записи не включаются в контекст', () => {
    const analysis = createAnalysis({
        excluded: [
            createEntry('3', 'rejected')
        ]
    });

    const result = createBuilder().build(analysis);

    assert.equal(
        JSON.stringify(result).includes('"3"'),
        false
    );
});

test('Обычные связи сохраняются', () => {
    const relation = createRelation(
        'r1',
        'related',
        createEntry('1'),
        createEntry('2', 'unverified')
    );

    const result = createBuilder().build(
        createAnalysis({
            relations: [relation]
        })
    );

    assert.equal(result.relations.length, 1);
    assert.equal(result.relations[0].type, 'related');
});

test('Противоречия выделяются отдельно', () => {
    const relation = createRelation(
        'r1',
        'contradicts',
        createEntry('1'),
        createEntry('2')
    );

    const result = createBuilder().build(
        createAnalysis({
            relations: [relation],
            contradictions: [relation]
        })
    );

    assert.equal(result.contradictions.length, 1);
    assert.equal(result.contradictions[0].from.id, '1');
    assert.equal(result.contradictions[0].to.id, '2');
});

test('При отсутствии подходящих записей формируется unknown', () => {
    const result = createBuilder().build(
        createAnalysis({
            knowledge: [],
            uncertain: []
        })
    );

    assert.equal(result.unknown.length, 1);
    assert.equal(result.unknown[0].query, 'тестовый запрос');
});

test('При наличии записей unknown остаётся пустым', () => {
    const result = createBuilder().build(createAnalysis());

    assert.deepEqual(result.unknown, []);
});

test('Источники собираются без дубликатов', () => {
    const entry = createEntry('1');

    const relation = createRelation(
        'r1',
        'related',
        entry,
        createEntry('2')
    );

    const result = createBuilder().build(
        createAnalysis({
            knowledge: [entry],
            relations: [relation]
        })
    );

    assert.equal(
        result.sources.filter(source => source === entry.source).length,
        1
    );
});

test('Пустой запрос отклоняется', () => {
    assert.throws(
        () => createBuilder().build(
            createAnalysis({ query: '   ' })
        ),
        /непустой строкой/
    );
});

test('Некорректная структура анализа отклоняется', () => {
    assert.throws(
        () => createBuilder().build({
            query: 'тест',
            knowledge: [],
            uncertain: []
        }),
        /некорректную структуру/
    );
});

test('Неверный уровень достоверности записи отклоняется', () => {
    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                knowledge: [
                    createEntry('1', 'unverified')
                ]
            })
        ),
        /неподтверждённая запись/
    );
});

test('Связь с неверным типом отклоняется', () => {
    const relation = createRelation(
        'r1',
        'unknown-type',
        createEntry('1'),
        createEntry('2')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [relation]
            })
        ),
        /недопустимое значение/
    );
});

test('Исходный результат анализа не изменяется', () => {
    const analysis = createAnalysis();
    const original = structuredClone(analysis);

    createBuilder().build(analysis);

    assert.deepEqual(analysis, original);
});

test('Результат содержит корректную сводку', () => {
    const result = createBuilder().build(createAnalysis());

    assert.deepEqual(result.summary, {
        known: 1,
        uncertain: 1,
        relations: 0,
        contradictions: 0,
        unknown: 0
    });
});

test('Результат содержит метаданные об ограничении', () => {
    const result = createBuilder().build(
        createAnalysis()
    );

    assert.equal(
        result.metadata.truncated,
        false
    );

    assert.equal(
        result.metadata.maxCharacters,
        12000
    );

    assert.equal(
        result.metadata.actualCharacters,
        JSON.stringify(result).length
    );

    assert.deepEqual(
        result.metadata.omitted,
        {
            known: 0,
            uncertain: 0,
            relations: 0,
            contradictions: 0
        }
    );
});

test('Источники связанных записей тоже включаются в sources', () => {
    const relation = createRelation(
        'r1',
        'related',
        createEntry('1'),
        createEntry('2')
    );

    const result = createBuilder().build(
        createAnalysis({
            knowledge: [],
            uncertain: [],
            relations: [relation]
        })
    );

    assert.ok(result.sources.includes('Источник 1'));
    assert.ok(result.sources.includes('Источник 2'));
    assert.ok(result.sources.includes('Источник связи r1'));
});

test('Одинаковые связи не дублируются в результате', () => {
    const relation = createRelation(
        'r1',
        'related',
        createEntry('1'),
        createEntry('2')
    );

    const result = createBuilder().build(
        createAnalysis({
            relations: [relation, structuredClone(relation)]
        })
    );

    assert.equal(result.relations.length, 1);
});

test('Противоречие должно присутствовать среди relations', () => {
    const contradiction = createRelation(
        'r1',
        'contradicts',
        createEntry('1'),
        createEntry('2')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [],
                contradictions: [contradiction]
            })
        ),
        /противореч/i
    );
});

test('Одинаковый ID разных связей отклоняется', () => {
    const first = createRelation(
        'r1',
        'related',
        createEntry('1'),
        createEntry('2')
    );

    const second = createRelation(
        'r1',
        'supports',
        createEntry('1'),
        createEntry('2')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [first, second]
            })
        ),
        /разные связи/i
    );
});

test('Противоречие из relations нельзя пропустить в contradictions', () => {
    const contradiction = createRelation(
        'r1',
        'contradicts',
        createEntry('1'),
        createEntry('2')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [contradiction],
                contradictions: []
            })
        ),
        /contradictions/i
    );
});

test('Ограничение размера действительно сокращает контекст', () => {
    const analysis = createAnalysis({
        knowledge: [
            {
                ...createEntry('1'),
                content: 'А'.repeat(2000)
            },
            {
                ...createEntry('2'),
                content: 'Б'.repeat(2000)
            }
        ],
        uncertain: []
    });

    const result = createBuilder().build(
        analysis,
        { maxCharacters: 1000 }
    );

    assert.ok(
        JSON.stringify(result).length <= 1000
    );

    assert.equal(result.metadata.truncated, true);
});

test('Запись либо включается целиком, либо исключается', () => {
    const entry = {
        ...createEntry('1'),
        content: 'А'.repeat(2000)
    };

    const result = createBuilder().build(
        createAnalysis({
            knowledge: [entry]
        }),
        { maxCharacters: 1000 }
    );

    assert.equal(result.known.length, 0);
    assert.equal(result.metadata.truncated, true);
});

test('Подтверждённое знание имеет приоритет перед большим неподтверждённым', () => {
    const known = createEntry('1');

    const uncertain = {
        ...createEntry('2'),
        confidence: 'unverified',
        content: 'Б'.repeat(3000)
    };

    const result = createBuilder().build(
        createAnalysis({
            knowledge: [known],
            uncertain: [uncertain]
        }),
        { maxCharacters: 1000 }
    );

    assert.equal(result.known.length, 1);
    assert.equal(result.uncertain.length, 0);
    assert.equal(result.metadata.truncated, true);
});

test('Большое противоречие исключается целиком', () => {
    const contradiction = createRelation(
        'r1',
        'contradicts',
        {
            ...createEntry('1'),
            content: 'А'.repeat(1500)
        },
        {
            ...createEntry('2'),
            content: 'Б'.repeat(1500)
        }
    );

    const result = createBuilder().build(
        createAnalysis({
            relations: [contradiction],
            contradictions: [contradiction]
        }),
        { maxCharacters: 1000 }
    );

    assert.equal(result.relations.length, 0);
    assert.equal(result.contradictions.length, 0);
    assert.equal(result.metadata.truncated, true);
});

test('Нулевой лимит размера отклоняется', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: 0
        }),
        /maxCharacters/
    );
});

test('Отрицательный лимит размера отклоняется', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: -100
        }),
        /maxCharacters/
    );
});

test('Дробный лимит размера отклоняется', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: 100.5
        }),
        /maxCharacters/
    );
});

test('Строковый лимит размера отклоняется', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: '1000'
        }),
        /maxCharacters/
    );
});

test('Неизвестная настройка отклоняется', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: 1000,
            unknownOption: true
        }),
        /unknownOption/
    );
});

test('Слишком маленький лимит отклоняется, если не помещается даже базовый контекст', () => {
    assert.throws(
        () => createBuilder().build(createAnalysis(), {
            maxCharacters: 1
        }),
        RangeError
    );
});

test('Фактический размер контекста соответствует JSON-сериализации', () => {
    const result = createBuilder().build(createAnalysis());

    assert.equal(
        result.metadata.actualCharacters,
        JSON.stringify(result).length
    );
});

test('Контекст помещается при лимите, равном его фактическому размеру', () => {
    const analysis = createAnalysis();

    const firstResult = createBuilder().build(analysis, {
        maxCharacters: 728
    });

    const exactLimit = firstResult.metadata.actualCharacters;

    const result = createBuilder().build(analysis, {
        maxCharacters: exactLimit
    });

    assert.equal(result.metadata.truncated, false);

    assert.equal(
        result.metadata.actualCharacters,
        exactLimit
    );

    assert.ok(
        result.metadata.actualCharacters <= exactLimit
    );
});

// Новые проверки валидации записей и связей.

test('Недопустимый тип записи отклоняется', () => {
    const entry = {
        ...createEntry('1'),
        type: 'unknown-type'
    };

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                knowledge: [entry]
            })
        ),
        /type имеет недопустимое значение/
    );
});

test('Отсутствующий тип записи отклоняется', () => {
    const entry = createEntry('1');
    delete entry.type;

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                knowledge: [entry]
            })
        ),
        /type имеет недопустимое значение/
    );
});

test('Отсутствующие и некорректные даты записи отклоняются', () => {
    for (const field of ['createdAt', 'updatedAt']) {
        for (const value of [undefined, '', 'not-a-date']) {
            const entry = {
                ...createEntry('1'),
                [field]: value
            };

            assert.throws(
                () => createBuilder().build(
                    createAnalysis({
                        knowledge: [entry]
                    })
                ),
                new RegExp(`${field}`)
            );
        }
    }
});

test('Самосвязь отклоняется', () => {
    const relation = createRelation(
        'r-self',
        'related',
        createEntry('1'),
        createEntry('1')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [relation]
            })
        ),
        /саму с собой/
    );
});

test('Самосвязь отклоняется даже при пробелах в ID', () => {
    const relation = createRelation(
        'r-self',
        'related',
        createEntry('1'),
        createEntry(' 1 ')
    );

    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                relations: [relation]
            })
        ),
        /саму с собой/
    );
});

test('ID записей нормализуются перед проверкой дубликатов', () => {
    assert.throws(
        () => createBuilder().build(
            createAnalysis({
                knowledge: [
                    createEntry('1')
                ],
                uncertain: [
                    createEntry(' 1 ', 'unverified')
                ]
            })
        ),
        /повторяющийся ID/
    );
});

test('Нормализованный ID записи возвращается без лишних пробелов', () => {
    const result = createBuilder().build(
        createAnalysis({
            knowledge: [
                createEntry(' 1 ')
            ],
            uncertain: []
        })
    );

    assert.equal(result.known[0].id, '1');
});

test('ID связей нормализуются при поиске дубликатов', () => {
    const first = createRelation(
        'r1',
        'related',
        createEntry('1'),
        createEntry('2')
    );

    const second = createRelation(
        ' r1 ',
        'related',
        createEntry('1'),
        createEntry('2')
    );

    // Проверяем только нормализацию ID.
    // Остальные данные связи должны совпадать.
    second.source = first.source;

    const result = createBuilder().build(
        createAnalysis({
            relations: [first, second]
        })
    );

    assert.equal(result.relations.length, 1);
    assert.equal(result.relations[0].id, 'r1');
});

test('Нормализованные ID концов связи возвращаются без лишних пробелов', () => {
    const relation = createRelation(
        ' r1 ',
        'related',
        createEntry(' 1 '),
        createEntry(' 2 ')
    );

    const result = createBuilder().build(
        createAnalysis({
            relations: [relation]
        })
    );

    assert.equal(result.relations[0].id, 'r1');
    assert.equal(result.relations[0].from.id, '1');
    assert.equal(result.relations[0].to.id, '2');
});
