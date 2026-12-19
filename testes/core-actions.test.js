
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ActionRegistry = require('../src/actions/action-registry');
const registerCoreActions = require('../src/actions/core-actions');

test('Базовое действие возвращает состояние ядра', async () => {
    const application = {
        getStatus() {
            return {
                state: 'running',
                uptimeSeconds: 42
            };
        }
    };

    const registry = new ActionRegistry(null, {
        application
    });

    registerCoreActions(registry);

    const result = await registry.execute('system.status');

    assert.equal(result.success, true);
    assert.deepEqual(result.result, {
        state: 'running',
        uptimeSeconds: 42
    });
});

test('Базовое действие сообщает об отсутствии приложения', async () => {
    const registry = new ActionRegistry();

    registerCoreActions(registry);

    const result = await registry.execute('system.status');

    assert.equal(result.success, false);
    assert.equal(result.code, 'ACTION_FAILED');
});
