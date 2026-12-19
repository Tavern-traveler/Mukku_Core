
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CONFIG_PATH = path.join(
    __dirname,
    '..',
    '..',
    'config',
    'permissions.json'
);

function loadPermissionConfig(configPath = CONFIG_PATH) {
    if (!fs.existsSync(configPath)) {
        throw new Error(
            `Файл конфигурации разрешений не найден: ${configPath}`
        );
    }

    let config;

    try {
        const content = fs.readFileSync(configPath, 'utf8');
        config = JSON.parse(content);
    } catch (error) {
        throw new Error(
            `Не удалось прочитать конфигурацию разрешений: ${error.message}`
        );
    }

    if (
        !config ||
        typeof config !== 'object' ||
        Array.isArray(config) ||
        !Array.isArray(config.permissions)
    ) {
        throw new Error(
            'Некорректная конфигурация: ожидается массив permissions.'
        );
    }

    for (const permission of config.permissions) {
        if (
            typeof permission !== 'string' ||
            !permission.trim()
        ) {
            throw new Error(
                'Конфигурация содержит некорректное разрешение.'
            );
        }
    }

    return config.permissions;
}

module.exports = loadPermissionConfig;





