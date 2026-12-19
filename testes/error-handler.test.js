
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { handleError } = require('../src/core/error-handler');
const { ERROR_CODES } = require('../src/core/result');

test('Обработчик возвращает стандартизированную ошибку', () => {
    const result = handleError(
        new Error('Внутренняя ошибка'),
        ERROR_CODES.INTERNAL_ERROR,
        'Не удалось выполнить операцию.'
    );

    assert.equal(result.success, false);
    assert.equal(result.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(result.message, 'Не удалось выполнить операцию.');
});

test('Обработчик использует сообщение по умолчанию', () => {
    const result = handleError(new Error('Ошибка'));

    assert.equal(result.success, false);
    assert.equal(
        result.message,
        'Во время выполнения произошла внутренняя ошибка.'
    );
});

test('Обработчик принимает нестандартное значение ошибки', () => {
    const result = handleError(
        'Неизвестная ошибка',
        ERROR_CODES.INTERNAL_ERROR,
        'Операция завершилась с ошибкой.'
    );

    assert.equal(result.success, false);
    assert.equal(result.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(result.message, 'Операция завершилась с ошибкой.');
});

test('Обработчик принимает null вместо ошибки', () => {
    const result = handleError(
        null,
        ERROR_CODES.INTERNAL_ERROR,
        'Произошёл сбой.'
    );

    assert.equal(result.success, false);
    assert.equal(result.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(result.message, 'Произошёл сбой.');
});

test('Обработчик принимает объект с невозможным преобразованием в строку', () => {
    const unusualError = {
        toString() {
            throw new Error('Ошибка преобразования');
        }
    };

    const result = handleError(
        unusualError,
        ERROR_CODES.INTERNAL_ERROR,
        'Произошёл сбой.'
    );

    assert.equal(result.success, false);
    assert.equal(result.code, ERROR_CODES.INTERNAL_ERROR);
    assert.equal(result.message, 'Произошёл сбой.');
});

test('Ошибка журналирования не прерывает обработку ошибки', () => {
    const logger = require('../src/core/logger');
    const originalError = logger.error;

    try {
        logger.error = () => {
            throw new Error('Ошибка журнала');
        };

        const result = handleError(
            new Error('Исходная ошибка'),
            ERROR_CODES.INTERNAL_ERROR,
            'Операция не выполнена.'
        );

        assert.equal(result.success, false);
        assert.equal(result.code, ERROR_CODES.INTERNAL_ERROR);
        assert.equal(result.message, 'Операция не выполнена.');
    } finally {
        logger.error = originalError;
    }
});
