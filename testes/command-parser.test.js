
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const parseCommand = require('../src/core/command-parser');

test('Разделение команды и аргументов', () => {
    const result = parseCommand('выполнить system.status');

    assert.deepEqual(result, {
        name: 'выполнить',
        arguments: 'system.status'
    });
});

test('Команда без аргументов', () => {
    const result = parseCommand('помощь');

    assert.deepEqual(result, {
        name: 'помощь',
        arguments: ''
    });
});

test('Пробелы вокруг команды удаляются', () => {
    const result = parseCommand('  выполнить   system.status  ');

    assert.deepEqual(result, {
        name: 'выполнить',
        arguments: 'system.status'
    });
});

test('Пустая строка возвращает пустые значения', () => {
    const result = parseCommand('   ');

    assert.deepEqual(result, {
        name: '',
        arguments: ''
    });
});

test('Внутренние пробелы аргументов сохраняются', () => {
    const result = parseCommand('выполнить files.search большой проект');

    assert.deepEqual(result, {
        name: 'выполнить',
        arguments: 'files.search большой проект'
    });
});
