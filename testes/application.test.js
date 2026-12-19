'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const logger = require('../src/core/logger');

const Application = require('../src/core/application');

test('Новое приложение находится в остановленном состоянии', () => {
    const app = new Application();

    assert.equal(app.isRunning, false);
    assert.equal(app.isStopping, false);

    assert.deepEqual(app.getStatus(), {
        state: 'stopped',
        uptimeSeconds: 0
    });
});

test('Приложение успешно запускается', async () => {
    const app = new Application();

    await app.start();

    assert.equal(app.isRunning, true);
    assert.equal(app.isStopping, false);
    assert.ok(app.startedAt instanceof Date);

    assert.equal(app.getStatus().state, 'running');

    await app.stop();
});

test('Повторный запуск не сбрасывает время начала работы', async () => {
    const app = new Application();

    await app.start();

    const originalStartedAt = app.startedAt;

    await app.start();

    assert.equal(app.startedAt, originalStartedAt);
    assert.equal(app.isRunning, true);

    await app.stop();
});

test('Приложение успешно останавливается', async () => {
    const app = new Application();

    await app.start();
    await app.stop();

    assert.equal(app.isRunning, false);
    assert.equal(app.isStopping, false);

    assert.deepEqual(app.getStatus(), {
        state: 'stopped',
        uptimeSeconds: 0
    });
});

test('Повторная остановка не вызывает ошибку', async () => {
    const app = new Application();

    await app.start();
    await app.stop();

    await assert.doesNotReject(async () => {
        await app.stop();
    });

    assert.equal(app.isRunning, false);
});

test('Приложение можно запустить повторно после остановки', async () => {
    const app = new Application();

    await app.start();
    await app.stop();

    await app.start();

    assert.equal(app.isRunning, true);
    assert.equal(app.getStatus().state, 'running');

    await app.stop();
});

test('Одновременный запуск не должен запускать приложение дважды', async () => {
    const logger = require('../src/core/logger');
    const originalInfo = logger.info;

    let startMessages = 0;

    logger.info = function (message, details) {
        if (message === 'Запуск ядра Микки...') {
            startMessages += 1;
        }

        return originalInfo.call(logger, message, details);
    };

    const app = new Application();

    try {
        await Promise.all([
            app.start(),
            app.start()
        ]);

        assert.equal(
            startMessages,
            1,
            'Сообщение о запуске должно появиться только один раз.'
        );

        assert.equal(app.isRunning, true);
    } finally {
        logger.info = originalInfo;
        await app.stop();
    }
});

test('Остановка во время запуска должна отменить запуск или дождаться его завершения', async () => {
    const logger = require('../src/core/logger');
    const originalInfo = logger.info;

    let releaseStartup;

    let notifyStartupReached;

    const startupReached = new Promise(resolve => {
        notifyStartupReached = resolve;
    });

    logger.info = function (message, details) {
        if (message === 'Запуск ядра Микки...') {
            notifyStartupReached();

            return new Promise(resolve => {
                releaseStartup = resolve;
            });
        }

        return originalInfo.call(logger, message, details);
    };

    const app = new Application();

    try {
        const starting = app.start();

        // Ждём, пока запуск остановится на записи в журнал.
        await startupReached;

        // Запрашиваем остановку, пока запуск ещё заблокирован.
const stopping = app.stop();

// Разрешаем запуску продолжиться.
releaseStartup();

// Дожидаемся завершения обеих операций.
await Promise.all([starting, stopping]);

        assert.equal(
            app.isRunning,
            false,
            'После остановки приложение не должно неожиданно запуститься.'
        );
    } finally {
        if (releaseStartup) {
            releaseStartup();
        }

        logger.info = originalInfo;

        await app.stop();
    }
});

test('Одновременная остановка не должна выполняться дважды', async () => {
    const logger = require('../src/core/logger');
    const originalInfo = logger.info;

    let stopMessages = 0;

    logger.info = function (message, details) {
        if (message === 'Получена команда завершения работы.') {
            stopMessages += 1;
        }

        return originalInfo.call(logger, message, details);
    };

    const app = new Application();

    try {
        await app.start();

        await Promise.all([
            app.stop(),
            app.stop()
        ]);

        assert.equal(
            stopMessages,
            1,
            'Сообщение об остановке должно появиться только один раз.'
        );

        assert.equal(app.isRunning, false);
        assert.equal(app.isStopping, false);
    } finally {
        logger.info = originalInfo;
        await app.stop();
    }
});

test('После ошибки запуска приложение может запуститься повторно', async () => {
    const app = new Application();
    const originalPerformStart = app.performStart;

    let attempts = 0;

    app.performStart = function () {
        attempts += 1;

        if (attempts === 1) {
            return Promise.reject(
                new Error('Тестовая ошибка запуска')
            );
        }

        return originalPerformStart.call(this);
    };

    await assert.rejects(
        app.start(),
        /Тестовая ошибка запуска/
    );

    assert.equal(app.isRunning, false);

    // Второй запуск должен создать новую операцию.
    await app.start();

    assert.equal(attempts, 2);
    assert.equal(app.isRunning, true);
    assert.equal(app.getStatus().state, 'running');

    await app.stop();
});

test('После ошибки остановки приложение может повторить остановку', async () => {
    const app = new Application();
    const originalGetStatus = app.getStatus;

    await app.start();

    let attempts = 0;

    app.getStatus = function () {
        attempts += 1;

        if (attempts === 1) {
            throw new Error('Тестовая ошибка остановки');
        }

        return originalGetStatus.call(this);
    };

    await assert.rejects(
        app.stop(),
        /Тестовая ошибка остановки/
    );

    assert.equal(app.isRunning, true);
    assert.equal(
        app.isStopping,
        false,
        'Флаг остановки должен сброситься после ошибки.'
    );

    // Восстанавливаем штатный метод и повторяем остановку.
    app.getStatus = originalGetStatus;

    await app.stop();

    assert.equal(app.isRunning, false);
    assert.equal(app.isStopping, false);
});

test('Новый запуск не должен начинаться до завершения остановки', async () => {
    const logger = require('../src/core/logger');
    const originalInfo = logger.info;

    let releaseStop;
    let notifyStopReached;

    let startMessages = 0;

    const stopReached = new Promise(resolve => {
        notifyStopReached = resolve;
    });

    logger.info = function (message, details) {
        if (message === 'Запуск ядра Микки...') {
            startMessages += 1;
        }

        if (message === 'Ядро Микки остановлено.') {
            notifyStopReached();

            return new Promise(resolve => {
                releaseStop = resolve;
            });
        }

        return originalInfo.call(logger, message, details);
    };

    const app = new Application();

    try {
        await app.start();

        const stopping = app.stop();

        // Дожидаемся последнего этапа остановки.
        await stopReached;

        // Запрашиваем новый запуск до завершения остановки.
        const starting = app.start();

        // Пока остановка заблокирована, второй запуск
        // не должен начинаться.
        assert.equal(
            startMessages,
            1,
            'Новый запуск начался до завершения остановки.'
        );

        releaseStop();

        await Promise.all([stopping, starting]);

        assert.equal(startMessages, 2);
        assert.equal(app.isRunning, true);
        assert.equal(app.isStopping, false);
    } finally {
        if (releaseStop) {
            releaseStop();
        }

        logger.info = originalInfo;

        await app.stop();
    }
});

test('Статус остаётся stopping до полного завершения остановки', async () => {
    const app = new Application();

    const originalInfo = logger.info;

    let releaseFinalLog;
    let notifyFinalLogStarted;

    const finalLogGate = new Promise(resolve => {
        releaseFinalLog = resolve;
    });

    const finalLogStarted = new Promise(resolve => {
        notifyFinalLogStarted = resolve;
    });

    let stopPromise;

    try {
        await app.start();

        logger.info = async (message, details) => {
            if (message === 'Ядро Микки остановлено.') {
                notifyFinalLogStarted();
                await finalLogGate;
                return;
            }

            return originalInfo(message, details);
        };

        stopPromise = app.stop();

        // Ждём, пока остановка дойдёт до последней записи в журнал.
        await finalLogStarted;

        assert.equal(
            app.getStatus().state,
            'stopping'
        );

        // Разрешаем остановке завершиться.
        releaseFinalLog();

        await stopPromise;

        assert.equal(
            app.getStatus().state,
            'stopped'
        );
    } finally {
        // Не оставляем остановку заблокированной даже при ошибке теста.
        releaseFinalLog();
        logger.info = originalInfo;

        if (stopPromise) {
            await stopPromise;
        }
    }
});