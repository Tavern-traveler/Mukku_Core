
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const ActionRegistry = require('../src/actions/action-registry');
const registerCoreActions = require('../src/actions/core-actions');
const MemoryStore = require('../src/memory/memory-store');

const eventMetadata = {
    eventSource: 'Тест memory-actions',
    reason: 'Проверка работы действия'
};

const directMetadata = {
    actor: 'system',
    source: 'Тест memory-actions',
    reason: 'Подготовка тестовых данных'
};

async function createEnvironment(t, permissionManager = null) {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'mukku-actions-')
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

    const permissions = permissionManager ?? {
        require() {}
    };

    const registry = new ActionRegistry(
        permissions,
        { memory }
    );

    registerCoreActions(registry);

    return {
        memory,
        registry
    };
}

function createAddInput(overrides = {}) {
    return {
        type: 'fact',
        content: 'Тестовая запись.',
        source: 'Сообщение пользователя',
        ...eventMetadata,
        ...overrides
    };
}

function createDirectEntry(memory, overrides = {}) {
    return memory.add({
        type: 'fact',
        content: 'Проверочная запись.',
        source: 'Тест',
        ...overrides
    }, directMetadata);
}

test('Регистрация действий памяти', async t => {
    const { registry } = await createEnvironment(t);

    const names = registry.getAll().map(
        action => action.name
    );

    assert.ok(names.includes('memory.list'));
    assert.ok(names.includes('memory.search'));
    assert.ok(names.includes('memory.get'));
    assert.ok(names.includes('memory.history'));
    assert.ok(names.includes('memory.add'));
    assert.ok(names.includes('memory.update'));
    assert.ok(names.includes('memory.confirm'));
    assert.ok(names.includes('memory.reject'));
    assert.ok(names.includes('memory.delete'));
    assert.ok(names.includes('memory.duplicates'));
    assert.ok(names.includes('memory.link'));
    assert.ok(names.includes('memory.relations'));
    assert.ok(names.includes('memory.unlink'));
});

test('Добавление записи через действие', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute(
        'memory.add',
        createAddInput()
    );

    assert.equal(result.success, true);
    assert.equal(result.result.type, 'fact');
    assert.equal(
        result.result.content,
        'Тестовая запись.'
    );
    assert.equal(result.result.confidence, 'unverified');
});

test('Получение записи через действие', async t => {
    const { memory, registry } = await createEnvironment(t);

    const created = await createDirectEntry(memory);

    const result = await registry.execute('memory.get', {
        id: created.id
    });

    assert.equal(result.success, true);
    assert.equal(result.result.id, created.id);
});

test('Поиск через действие', async t => {
    const { registry } = await createEnvironment(t);

    await registry.execute(
        'memory.add',
        createAddInput({
            type: 'project',
            content: 'Создание памяти Микки.'
        })
    );

    const result = await registry.execute('memory.search', {
        query: 'памяти'
    });

    assert.equal(result.success, true);
    assert.equal(result.result.length, 1);
});

test('Изменение записи через действие', async t => {
    const { registry } = await createEnvironment(t);

    const created = await registry.execute(
        'memory.add',
        createAddInput({
            content: 'Старый текст.'
        })
    );

    assert.equal(created.success, true);

    const result = await registry.execute('memory.update', {
        id: created.result.id,
        content: 'Новый текст.',
        eventSource: 'Тест memory-actions',
        reason: 'Проверка изменения записи'
    });

    assert.equal(result.success, true);
    assert.equal(result.result.content, 'Новый текст.');
});

test('Удаление записи через действие', async t => {
    const { registry } = await createEnvironment(t);

    const created = await registry.execute(
        'memory.add',
        createAddInput({
            content: 'Запись для удаления.'
        })
    );

    assert.equal(created.success, true);

    const result = await registry.execute('memory.delete', {
        id: created.result.id,
        eventSource: 'Тест memory-actions',
        reason: 'Проверка удаления записи'
    });

    assert.equal(result.success, true);
    assert.equal(result.result.id, created.result.id);

    const check = await registry.execute('memory.get', {
        id: created.result.id
    });

    assert.equal(check.success, true);
    assert.equal(check.result, null);
});

test('История доступна через действие', async t => {
    const { registry } = await createEnvironment(t);

    const created = await registry.execute(
        'memory.add',
        createAddInput({
            content: 'Запись для проверки истории.'
        })
    );

    assert.equal(created.success, true);

    const result = await registry.execute('memory.history', {
        id: created.result.id
    });

    assert.equal(result.success, true);
    assert.equal(result.result.length, 1);
    assert.equal(result.result[0].operation, 'created');
});

test('Отклонение записи через действие', async t => {
    const { registry } = await createEnvironment(t);

    const created = await registry.execute(
        'memory.add',
        createAddInput({
            content: 'Запись для отклонения.'
        })
    );

    assert.equal(created.success, true);

    const result = await registry.execute('memory.reject', {
        id: created.result.id,
        eventSource: 'Тест memory-actions',
        reason: 'Проверка отклонения записи'
    });

    assert.equal(result.success, true);
    assert.equal(result.result.confidence, 'rejected');
});

test('Некорректные данные отклоняются до выполнения действия', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute(
        'memory.add',
        createAddInput({
            type: 'unknown'
        })
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Отсутствующее обязательное поле отклоняется', async t => {
    const { registry } = await createEnvironment(t);

    const input = createAddInput();
    delete input.eventSource;

    const result = await registry.execute('memory.add', input);

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Неизвестные поля отклоняются', async t => {
    const { registry } = await createEnvironment(t);

    const result = await registry.execute(
        'memory.add',
        createAddInput({
            admin: true
        })
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'INVALID_INPUT');
});

test('Чтение требует разрешения memory.read', async t => {
    const { registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.read') {
                throw new Error('Доступ запрещён.');
            }
        }
    });

    const result = await registry.execute('memory.list');

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
});

test('Запись требует разрешения memory.write', async t => {
    const { registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.write') {
                throw new Error('Доступ запрещён.');
            }
        }
    });

    const result = await registry.execute(
        'memory.add',
        createAddInput()
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
});

test('Удаление требует отдельного разрешения memory.delete', async t => {
    const { registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.delete') {
                throw new Error('Доступ запрещён.');
            }
        }
    });

    const result = await registry.execute('memory.delete', {
        id: 'test-id',
        eventSource: 'Тест',
        reason: 'Проверка разрешения'
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
});

test('Подтверждение записи требует отдельного разрешения', async t => {
    const { memory, registry } = await createEnvironment(t, {
        require(permission) {
            if (permission === 'memory.confirm') {
                throw new Error('Подтверждение запрещено.');
            }
        }
    });

    const created = await createDirectEntry(memory, {
        content: 'Неподтверждённая запись.'
    });

    const result = await registry.execute('memory.confirm', {
        id: created.id,
        eventSource: 'Тест',
        reason: 'Проверка разрешения'
    });

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');

    const unchanged = await memory.get(created.id);

    assert.equal(unchanged.confidence, 'unverified');
});
