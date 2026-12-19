
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const CommandLine = require('../src/core/command-line');

function createRegistry() {
    return {
        calls: [],

        async execute(name, context) {
            this.calls.push({ name, context });

            return {
                success: true,
                result: 'Команда выполнена.'
            };
        }
    };
}

test('Командная строка передаёт имя команды в реестр', async () => {
    const registry = createRegistry();
    const application = {};

    const commandLine = new CommandLine(
        application,
        registry
    );

    await commandLine.processLine('помощь');

    assert.equal(registry.calls.length, 1);
    assert.equal(registry.calls[0].name, 'помощь');
});

test('Аргументы передаются отдельно от имени команды', async () => {
    const registry = createRegistry();

    const commandLine = new CommandLine(
        {},
        registry
    );

    await commandLine.processLine(
        'выполнить system.status'
    );

    assert.equal(
        registry.calls[0].context.arguments,
        'system.status'
    );
});

test('Внутренние пробелы аргументов сохраняются', async () => {
    const registry = createRegistry();

    const commandLine = new CommandLine(
        {},
        registry
    );

    await commandLine.processLine(
        'выполнить files.search большой проект'
    );

    assert.equal(
        registry.calls[0].context.arguments,
        'files.search большой проект'
    );
});

test('Пустая строка не передаётся в реестр', async () => {
    const registry = createRegistry();

    const commandLine = new CommandLine(
        {},
        registry
    );

    const result = await commandLine.processLine('   ');

    assert.equal(result, null);
    assert.equal(registry.calls.length, 0);
});

test('Контекст содержит приложение и реестр', async () => {
    const registry = createRegistry();
    const application = { marker: 'application' };

    const commandLine = new CommandLine(
        application,
        registry
    );

    await commandLine.processLine('помощь');

    const context = registry.calls[0].context;

    assert.equal(context.application, application);
    assert.equal(context.registry, registry);
    assert.equal(typeof context.close, 'function');
});

test('Ошибка реестра передаётся вызывающему коду', async () => {
    const registry = {
        async execute() {
            throw new Error('Тестовая ошибка');
        }
    };

    const commandLine = new CommandLine(
        {},
        registry
    );

    await assert.rejects(
        commandLine.processLine('помощь'),
        /Тестовая ошибка/
    );
});

test('Неизвестная команда возвращает ошибку реестра', async () => {
    const registry = {
        async execute() {
            return {
                success: false,
                code: 'COMMAND_NOT_FOUND',
                message: 'Команда не найдена.'
            };
        }
    };

    const commandLine = new CommandLine(
        {},
        registry
    );

    const result = await commandLine.processLine(
        'несуществующая'
    );

    assert.equal(result.success, false);
    assert.equal(result.code, 'COMMAND_NOT_FOUND');
});
