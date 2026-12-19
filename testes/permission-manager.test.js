'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const PermissionManager = require('../src/security/permission-manager');

test('Новые разрешения по умолчанию отсутствуют', () => {
    const manager = new PermissionManager();

    assert.equal(manager.isAllowed('files.read'), false);
});

test('Выдача разрешения работает', () => {
    const manager = new PermissionManager();

    manager.grant('files.read');

    assert.equal(manager.isAllowed('files.read'), true);
});

test('Отзыв разрешения работает', () => {
    const manager = new PermissionManager(['files.read']);

    const result = manager.revoke('files.read');

    assert.equal(result, true);
    assert.equal(manager.isAllowed('files.read'), false);
});

test('Запрещённое действие вызывает ошибку', () => {
    const manager = new PermissionManager();

    assert.throws(() => {
        manager.require('files.write');
    }, /Доступ запрещён/);
});

test('Разрешённое действие проходит проверку', () => {
    const manager = new PermissionManager(['system.read']);

    assert.equal(manager.require('system.read'), true);
});

test('Названия разрешений нормализуются', () => {
    const manager = new PermissionManager();

    manager.grant(' FILES.READ ');

    assert.equal(manager.isAllowed('files.read'), true);
});

test('Пустое название разрешения отклоняется', () => {
    const manager = new PermissionManager();

    assert.throws(() => {
        manager.grant('   ');
    }, /непустой строкой/);
});

test('Получение списка разрешений работает', () => {
    const manager = new PermissionManager([
        'files.read',
        'system.read'
    ]);

    assert.deepEqual(
        manager.getAll().sort(),
        ['files.read', 'system.read']
    );
});


test('Выдача разрешения записывается в журнал аудита', () => {
    const events = [];

    const manager = new PermissionManager([], (event, details) => {
        events.push({ event, details });
    });

    manager.grant('file.read');

    assert.equal(events.length, 1);
    assert.equal(events[0].event, 'permission.granted');
    assert.equal(events[0].details.permission, 'file.read');
});

test('Отзыв разрешения записывается в журнал аудита', () => {
    const events = [];

    const manager = new PermissionManager([], (event, details) => {
        events.push({ event, details });
    });

    manager.grant('file.read');
    manager.revoke('file.read');

    assert.equal(events.length, 2);
    assert.equal(events[1].event, 'permission.revoked');
    assert.equal(events[1].details.permission, 'file.read');
});

test('Ошибка аудита не позволяет выдать разрешение', () => {
    const manager = new PermissionManager([], () => {
        throw new Error('Ошибка записи журнала');
    });

    assert.throws(
        () => manager.grant('file.read'),
        /Ошибка записи журнала/
    );

    assert.equal(manager.isAllowed('file.read'), false);
});

test('Ошибка аудита не позволяет отозвать разрешение', () => {
    let shouldFail = false;

    const manager = new PermissionManager([], () => {
        if (shouldFail) {
            throw new Error('Ошибка записи журнала');
        }
    });

    manager.grant('file.read');
    shouldFail = true;

    assert.throws(
        () => manager.revoke('file.read'),
        /Ошибка записи журнала/
    );

    assert.equal(manager.isAllowed('file.read'), true);
});
