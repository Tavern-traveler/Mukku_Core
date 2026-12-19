
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    ERROR_CODES,
    success,
    failure
} = require('../src/core/result');

test('Успешный результат имеет единый формат', () => {
    const result = success({ state: 'running' });

    assert.deepEqual(result, {
        success: true,
        code: 'OK',
        result: { state: 'running' }
    });
});

test('Успешный результат без данных возвращает null', () => {
    const result = success();

    assert.equal(result.success, true);
    assert.equal(result.code, ERROR_CODES.OK);
    assert.equal(result.result, null);
});

test('Ошибка имеет единый формат', () => {
    const result = failure(
        ERROR_CODES.ACTION_NOT_FOUND,
        'Действие не найдено.'
    );

    assert.deepEqual(result, {
        success: false,
        code: 'ACTION_NOT_FOUND',
        message: 'Действие не найдено.'
    });
});

test('Пробелы вокруг сообщения об ошибке удаляются', () => {
    const result = failure(
        ERROR_CODES.INTERNAL_ERROR,
        '  Внутренняя ошибка.  '
    );

    assert.equal(result.message, 'Внутренняя ошибка.');
});

test('Неизвестный код ошибки отклоняется', () => {
    assert.throws(
        () => failure('UNKNOWN_ERROR', 'Ошибка.'),
        /Некорректный код ошибки/
    );
});

test('Код успешного результата нельзя использовать как ошибку', () => {
    assert.throws(
        () => failure(ERROR_CODES.OK, 'Ошибка.'),
        /Некорректный код ошибки/
    );
});

test('Пустое сообщение об ошибке отклоняется', () => {
    assert.throws(
        () => failure(ERROR_CODES.INTERNAL_ERROR, '   '),
        /непустой строкой/
    );
});

test('Список кодов ошибок нельзя изменить', () => {
    assert.throws(
        () => {
            ERROR_CODES.OK = 'BROKEN';
        },
        TypeError
    );

    assert.equal(ERROR_CODES.OK, 'OK');
});
