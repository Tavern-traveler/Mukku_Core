
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const ActionRegistry = require('../src/actions/action-registry');
const registerCoreActions = require('../src/actions/core-actions');
const MemoryStore = require('../src/memory/memory-store');
const KnowledgeEngine = require('../src/knowledge/knowledge-engine');

const directMetadata = {
    actor: 'system',
    source: 'Тест knowledge-actions',
    reason: 'Подготовка тестовых данных'
};

async function createEnvironment(t, permissionManager = null) {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'mukku-knowledge-actions-')
    );

    t.after(async () => {
        await fs.rm(directory, {
            recursive: true,
            force: true
        });
    });

    const memory = new MemoryStore({
        filePath: path.join(directory, 'memory.json')
    });

    await memory.initialize();

    const knowledge = new KnowledgeEngine({
        memory
    });

    const permissions = permissionManager ?? {
        require() {}
    };

    const registry = new ActionRegistry(
        permissions,
        {
            memory,
            knowledge
        }
    );

    registerCoreActions(registry);

    return {
        memory,
        knowledge,
        registry
    };
}

test('Регистрация действия knowledge.analyze', async t => {
    const { registry } = await createEnvironment(t);

    const names = registry.getAll().map(
        action => action.name
    );

    assert.ok(names.includes('knowledge.analyze'));
});

test('Анализ через действие возвращает результат Knowledge Engine', async t => {
    const { memory, registry } = await createEnvironment(t);

    await memory.add({
        type: 'fact',
        content: 'Микки умеет управлять магией.',
        source: 'Тестовый источник'
    }, directMetadata);

    const result = await registry.execute('knowledge.analyze', {
        query: 'магией'
    });

    assert.equal(result.success, true);

    assert.equal(result.result.query, 'магией');
    assert.equal(result.result.knowledge.length, 0);
    assert.equal(result.result.uncertain.length, 1);
    assert.equal(result.result.excluded.length, 0);

    assert.equal(
        result.result.uncertain[0].content,
        'Микки умеет управлять магией.'
    );
});

test('Параметр limit передаётся в Knowledge Engine', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.analyze', {
        query: 'магия',
        limit: 5
    });

    assert.equal(result.success, true);
    assert.equal(result.result.query, 'магия');
});

test('Анализ требует разрешения memory.read', async t => {
    const { registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.read') {
                throw new Error('Доступ запрещён.');
            }
        }
    });

    const result = await registry.execute('knowledge.analyze', {
        query: 'магия'
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
});

test('Отсутствующий запрос отклоняется', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.analyze', {});

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Пустой запрос отклоняется', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.analyze', {
        query: '   '
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Некорректный limit отклоняется', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.analyze', {
        query: 'магия',
        limit: 0
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Неизвестные параметры отклоняются', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.analyze', {
        query: 'магия',
        admin: true
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Knowledge Engine не изменяет память при анализе через действие', async t => {
    const { memory, registry } = await createEnvironment(t);

    const created = await memory.add({
        type: 'fact',
        content: 'Проверка неизменности памяти.',
        source: 'Тестовый источник'
    }, directMetadata);

    const before = await memory.getHistory(created.id);

    const result = await registry.execute('knowledge.analyze', {
        query: 'неизменности'
    });

    assert.equal(result.success, true);

    const after = await memory.getHistory(created.id);

    assert.deepEqual(after, before);
});
