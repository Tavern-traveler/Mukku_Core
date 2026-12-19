
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const loadPermissionConfig = require('../src/security/permission-config');

function createTempConfig(content) {
    const directory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'micky-permissions-')
    );

    const filePath = path.join(directory, 'permissions.json');

    fs.writeFileSync(filePath, content, 'utf8');

    return {
        filePath,
        cleanup() {
            fs.rmSync(directory, {
                recursive: true,
                force: true
            });
        }
    };
}

test('Загрузка корректной конфигурации работает', () => {
    const file = createTempConfig(
        JSON.stringify({
            permissions: ['files.read', 'system.read']
        })
    );

    try {
        const permissions = loadPermissionConfig(file.filePath);

        assert.deepEqual(
            permissions,
            ['files.read', 'system.read']
        );
    } finally {
        file.cleanup();
    }
});

test('Пустой список разрешений загружается', () => {
    const file = createTempConfig(
        JSON.stringify({ permissions: [] })
    );

    try {
        const permissions = loadPermissionConfig(file.filePath);

        assert.deepEqual(permissions, []);
    } finally {
        file.cleanup();
    }
});

test('Повреждённый JSON отклоняется', () => {
    const file = createTempConfig('{ invalid json }');

    try {
        assert.throws(
            () => loadPermissionConfig(file.filePath),
            /Не удалось прочитать конфигурацию/
        );
    } finally {
        file.cleanup();
    }
});

test('Отсутствующий файл отклоняется', () => {
    const missingPath = path.join(
        os.tmpdir(),
        'micky-missing-permissions.json'
    );

    assert.throws(
        () => loadPermissionConfig(missingPath),
        /Файл конфигурации разрешений не найден/
    );
});

test('Отсутствующий массив permissions отклоняется', () => {
    const file = createTempConfig(
        JSON.stringify({ settings: {} })
    );

    try {
        assert.throws(
            () => loadPermissionConfig(file.filePath),
            /ожидается массив permissions/
        );
    } finally {
        file.cleanup();
    }
});

test('Некорректные элементы списка разрешений отклоняются', () => {
    const file = createTempConfig(
        JSON.stringify({
            permissions: ['files.read', '', 123]
        })
    );

    try {
        assert.throws(
            () => loadPermissionConfig(file.filePath),
            /некорректное разрешение/
        );
    } finally {
        file.cleanup();
    }
});
