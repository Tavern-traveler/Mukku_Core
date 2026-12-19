
'use strict';

const logger = require('./logger');

// Ошибка журналирования не должна нарушать работу ядра.
async function safeLog(level, message, details = null) {
    try {
        await logger[level](message, details);
    } catch {
        // Ошибка записи не должна прерывать работу приложения.
    }
}

class Application {
    constructor() {
        this.isRunning = false;
        this.isStopping = false;
        this.startedAt = null;

        // Хранит текущую операцию запуска.
        this.startPromise = null;
        this.stopPromise = null;
    }

    start() {
    // Если остановка ещё выполняется, ждём её завершения.
    if (this.stopPromise) {
        return this.stopPromise.then(() => this.start());
    }

    if (this.isRunning) {
        return safeLog('warn', 'Ядро уже запущено.');
    }

    // Не допускаем параллельных запусков.
    if (this.startPromise) {
        return this.startPromise;
    }

    const operation = this.performStart();

    this.startPromise = operation.finally(() => {
        this.startPromise = null;
    });

    return this.startPromise;
}

    async performStart() {
        await safeLog('info', 'Запуск ядра Микки...');

        try {
            this.startedAt = new Date();
            this.isRunning = true;

            await safeLog('info', 'Ядро успешно запущено.');
            await safeLog('info', 'Режим работы: базовый.');
            await safeLog(
                'info',
                'Модули искусственного интеллекта пока не подключены.'
            );
        } catch (error) {
            this.isRunning = false;

            await safeLog(
                'error',
                'Не удалось запустить ядро.',
                error.stack
            );

            throw error;
        }
    }

    getStatus() {
    const uptimeSeconds = this.startedAt
        ? Math.floor(
            (Date.now() - this.startedAt.getTime()) / 1000
        )
        : 0;

    if (this.isStopping) {
        return {
            state: 'stopping',
            uptimeSeconds
        };
    }

    if (!this.isRunning) {
        return {
            state: 'stopped',
            uptimeSeconds: 0
        };
    }

    return {
        state: 'running',
        uptimeSeconds
    };
}

    async performStop() {
    this.isStopping = true;

    try {
        await safeLog(
            'info',
            'Получена команда завершения работы.'
        );

        const status = this.getStatus();

        await safeLog(
            'info',
            `Время работы ядра: ${status.uptimeSeconds} сек.`
        );

        this.isRunning = false;

        await safeLog('info', 'Ядро Микки остановлено.');
    } finally {
        this.isStopping = false;
    }
}
    
stop() {
    // Если остановка уже выполняется, присоединяемся к ней.
    if (this.stopPromise) {
        return this.stopPromise;
    }

    // Если запуск ещё выполняется, сначала дожидаемся его.
    if (this.startPromise) {
        return this.startPromise.then(() => this.stop());
    }

    if (!this.isRunning) {
        return Promise.resolve();
    }

    const operation = this.performStop();

    this.stopPromise = operation.finally(() => {
        this.stopPromise = null;
    });

    return this.stopPromise;
}

}

module.exports = Application;




