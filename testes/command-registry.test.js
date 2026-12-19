'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const PermissionManager = require('../src/security/permission-manager');
const CommandRegistry = require('../src/commands/command-registry');

test('Регистрация и выполнение команды', async () => {
    const registry = new CommandRegistry();

    registry.register('привет', 'Тестовая команда', () => 'Привет, Микки!');

    const result = await registry.execute('привет');

    assert.equal(result.success, true);
    assert.equal(result.result, 'Привет, Микки!');
});

test('Неизвестная команда возвращает ошибку', async () => {
    const registry = new CommandRegistry();

    const result = await registry.execute('несуществующая');

    assert.equal(result.success, false);
    assert.match(result.message, /не найдена/);
});

test('Повторная регистрация команды запрещена', () => {
    const registry = new CommandRegistry();

    registry.register('тест', 'Первая регистрация', () => 'OK');

    assert.throws(() => {
        registry.register('тест', 'Дубликат', () => 'OK');
    }, /уже зарегистрирована/);
});

test('Ошибка обработчика не ломает диспетчер', async () => {
    const registry = new CommandRegistry();

    registry.register('ошибка', 'Тест ошибки', () => {
        throw new Error('Тестовое исключение');
    });

    registry.register('рабочая', 'Рабочая команда', () => {
        return 'Команда выполнена';
    });

    const result = await registry.execute('ошибка');

    assert.equal(result.success, false);
    assert.equal(result.code, 'COMMAND_FAILED');
    assert.match(result.message, /Ошибка выполнения/);
    assert.equal(Object.hasOwn(result, 'error'), false);

    const nextResult = await registry.execute('рабочая');

    assert.equal(nextResult.success, true);
    assert.equal(nextResult.result, 'Команда выполнена');
});

test('Получение списка зарегистрированных команд', () => {
    const registry = new CommandRegistry();

    registry.register('одна', 'Первая', () => {});
    registry.register('две', 'Вторая', () => {});

    const commands = registry.getAll();

    assert.equal(commands.length, 2);
    assert.equal(commands[0].name, 'одна');
    assert.equal(commands[1].name, 'две');
});


test('Команда с разрешением выполняется при наличии доступа', async () => {
    const permissions = new PermissionManager(['files.read']);
    const registry = new CommandRegistry(permissions);

    registry.register(
        'прочитать',
        'Чтение файла',
        () => 'Файл прочитан.',
        { permission: 'files.read' }
    );

    const result = await registry.execute('прочитать');

    assert.equal(result.success, true);
    assert.equal(result.result, 'Файл прочитан.');
});

test('Запрещённая команда не запускает обработчик', async () => {
    const permissions = new PermissionManager();
    const registry = new CommandRegistry(permissions);

    let handlerExecuted = false;

    registry.register(
        'удалить',
        'Удаление файла',
        () => {
            handlerExecuted = true;
        },
        { permission: 'files.write' }
    );

    const result = await registry.execute('удалить');

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_DENIED');
    assert.equal(handlerExecuted, false);
});

test('Команда с разрешением не выполняется без менеджера доступа', async () => {
    const registry = new CommandRegistry();

    registry.register(
        'системная_операция',
        'Защищённая операция',
        () => 'Выполнено.',
        { permission: 'system.settings' }
    );

    const result = await registry.execute('системная_операция');

    assert.equal(result.success, false);
    assert.equal(result.code, 'PERMISSION_MANAGER_UNAVAILABLE');
});

test('Реестр показывает необходимые разрешения команд', () => {
    const permissions = new PermissionManager();
    const registry = new CommandRegistry(permissions);

    registry.register(
        'чтение',
        'Чтение данных',
        () => {},
        { permission: 'files.read' }
    );

    const commands = registry.getAll();

    assert.equal(commands[0].permission, 'files.read');
});
