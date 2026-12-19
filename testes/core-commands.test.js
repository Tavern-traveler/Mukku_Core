
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Application = require('../src/core/application');
const PermissionManager = require('../src/security/permission-manager');
const CommandRegistry = require('../src/commands/command-registry');
const ActionRegistry = require('../src/actions/action-registry');
const registerCoreCommands = require('../src/commands/core-commands');
const registerCoreActions = require('../src/actions/core-actions');


function createCommandEnvironment() {
    const application = new Application();
    const permissions = new PermissionManager();

    const actionRegistry = new ActionRegistry(
        permissions,
        { application }
    );

    registerCoreActions(actionRegistry);

    const commandRegistry = new CommandRegistry(permissions);

    registerCoreCommands(
        commandRegistry,
        permissions,
        actionRegistry
    );

    return {
        actionRegistry,
        commandRegistry
    };
}


test('Команда system.status выполняется через реестр действий', async () => {
    const application = new Application();
    const permissions = new PermissionManager();

    const actionRegistry = new ActionRegistry(
        permissions,
        { application }
    );

    registerCoreActions(actionRegistry);

    const commandRegistry = new CommandRegistry(permissions);

    registerCoreCommands(
        commandRegistry,
        permissions,
        actionRegistry
    );

    const execution = await commandRegistry.execute('system.status');

    assert.equal(execution.success, true);
    assert.match(execution.result, /Результат системного действия/);
    assert.match(execution.result, /"state": "stopped"/);
});


test('Команда выполнить запускает действие через реестр', async () => {
    const application = new Application();
    const permissions = new PermissionManager();

    const actionRegistry = new ActionRegistry(
        permissions,
        { application }
    );

    registerCoreActions(actionRegistry);

    const commandRegistry = new CommandRegistry(permissions);

    registerCoreCommands(
        commandRegistry,
        permissions,
        actionRegistry
    );

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'system.status'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /system.status/);
    assert.match(execution.result, /"state": "stopped"/);
});

test('Команда выполнить сообщает об отсутствующем названии действия', async () => {
    const application = new Application();
    const permissions = new PermissionManager();

    const actionRegistry = new ActionRegistry(
        permissions,
        { application }
    );

    registerCoreActions(actionRegistry);

    const commandRegistry = new CommandRegistry(permissions);

    registerCoreCommands(
        commandRegistry,
        permissions,
        actionRegistry
    );

    const execution = await commandRegistry.execute('выполнить', {
        arguments: ''
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /название действия/i);
});

test('Команда выполнить не запускает неизвестное действие', async () => {
    const application = new Application();
    const permissions = new PermissionManager();

    const actionRegistry = new ActionRegistry(
        permissions,
        { application }
    );

    registerCoreActions(actionRegistry);

    const commandRegistry = new CommandRegistry(permissions);

    registerCoreCommands(
        commandRegistry,
        permissions,
        actionRegistry
    );

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'unknown.action'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /ошибка действия/i);
});


test('Команда выполнить передаёт корректный JSON в действие', async () => {
    const { actionRegistry, commandRegistry } =
        createCommandEnvironment();

    actionRegistry.register(
        'test.echo',
        'Тестовое действие возврата аргументов.',
        async ({ input }) => input,
        {
            inputSchema: {
                type: 'object',
                required: ['message'],
                properties: {
                    message: {
                        type: 'string',
                        minLength: 1
                    }
                },
                additionalProperties: false
            }
        }
    );

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'test.echo {"message":"Привет, Микки!"}'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /test\.echo/);
    assert.match(execution.result, /Привет, Микки!/);
});

test('Команда выполнить отклоняет некорректный JSON', async () => {
    const { commandRegistry } = createCommandEnvironment();

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'system.status {"broken":}'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /некорректный JSON/i);
});

test('Команда выполнить отклоняет JSON-массив', async () => {
    const { commandRegistry } = createCommandEnvironment();

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'system.status ["value"]'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /JSON-объект/i);
});

test('Команда выполнить отклоняет JSON-примитив', async () => {
    const { commandRegistry } = createCommandEnvironment();

    const execution = await commandRegistry.execute('выполнить', {
        arguments: 'system.status 42'
    });

    assert.equal(execution.success, true);
    assert.match(execution.result, /JSON-объект/i);
});

