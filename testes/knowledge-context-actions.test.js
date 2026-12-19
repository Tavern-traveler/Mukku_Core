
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
const KnowledgeContextBuilder = require('../src/knowledge/knowledge-context-builder');

const directMetadata = {
    actor: 'system',
    source: 'Тест knowledge-context-actions',
    reason: 'Подготовка тестовых данных'
};

async function createEnvironment(t, permissionManager = null) {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'mukku-knowledge-context-actions-')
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

    const knowledgeContextBuilder = new KnowledgeContextBuilder();

    const permissions = permissionManager ?? {
        require() {}
    };

    const registry = new ActionRegistry(
        permissions,
        {
            memory,
            knowledge,
            knowledgeContextBuilder
        }
    );

    registerCoreActions(registry);

    return {
        memory,
        knowledge,
        knowledgeContextBuilder,
        registry
    };
}

test('Регистрация действия knowledge.context', async t => {
    const { registry } = await createEnvironment(t);

    const names = registry.getAll().map(
        action => action.name
    );

    assert.ok(names.includes('knowledge.context'));
});

test('Подготовка контекста возвращает результат Builder', async t => {
    const { memory, registry } = await createEnvironment(t);

    await memory.add({
        type: 'fact',
        content: 'Микки умеет управлять магией.',
        source: 'Тестовый источник'
    }, directMetadata);

    const result = await registry.execute('knowledge.context', {
        query: 'магией'
    });

    assert.equal(result.success, true);

    assert.equal(result.result.query, 'магией');
    assert.equal(result.result.uncertain.length, 1);

    assert.equal(
        result.result.uncertain[0].content,
        'Микки умеет управлять магией.'
    );

    assert.ok(result.result.metadata);
});

test('Параметр limit передаётся в Knowledge Engine', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.context', {
        query: 'магия',
        limit: 5
    });

    assert.equal(result.success, true);
    assert.equal(result.result.query, 'магия');
});

test('Параметр maxCharacters передаётся в Builder', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.context', {
        query: 'магия',
        maxCharacters: 1000
    });

    assert.equal(result.success, true);
    assert.equal(result.result.metadata.maxCharacters, 1000);
});

test('Подготовка контекста требует разрешения memory.read', async t => {
    const { registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.read') {
                throw new Error('Доступ запрещён.');
            }
        }
    });

    const result = await registry.execute('knowledge.context', {
        query: 'магия'
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
});

test('Отсутствующий и пустой запросы отклоняются', async t => {
    const { registry } = await createEnvironment(t);

    const missing = await registry.execute('knowledge.context', {});

    const empty = await registry.execute('knowledge.context', {
        query: '   '
    });

    assert.equal(missing.success, false);
    assert.equal(missing.code, 'INVALID_INPUT');

    assert.equal(empty.success, false);
    assert.equal(empty.code, 'INVALID_INPUT');
});

test('Некорректные значения limit и maxCharacters отклоняются', async t => {
    const { registry } = await createEnvironment(t);

    const invalidLimit = await registry.execute('knowledge.context', {
        query: 'магия',
        limit: 0
    });

    const invalidMaxCharacters = await registry.execute(
        'knowledge.context',
        {
            query: 'магия',
            maxCharacters: 0
        }
    );

    assert.equal(invalidLimit.success, false);
    assert.equal(invalidLimit.code, 'INVALID_INPUT');

    assert.equal(invalidMaxCharacters.success, false);
    assert.equal(invalidMaxCharacters.code, 'INVALID_INPUT');
});

test('Неизвестные параметры отклоняются', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute('knowledge.context', {
        query: 'магия',
        admin: true
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Подготовка контекста не изменяет память', async t => {
    const { memory, registry } = await createEnvironment(t);

    const created = await memory.add({
        type: 'fact',
        content: 'Проверка неизменности памяти.',
        source: 'Тестовый источник'
    }, directMetadata);

    const before = await memory.getHistory(created.id);

    const result = await registry.execute('knowledge.context', {
        query: 'неизменности'
    });

    assert.equal(result.success, true);

    const after = await memory.getHistory(created.id);

    assert.deepEqual(after, before);
});
