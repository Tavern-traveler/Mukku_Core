
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const LOG_DIRECTORY = path.join(
    __dirname,
    '..',
    '..',
    'logs'
);

const LOG_FILE = path.join(
    LOG_DIRECTORY,
    'application.log'
);

function serializeRecord(record) {
    try {
        return JSON.stringify(record);
    } catch {
        return JSON.stringify({
            timestamp: record.timestamp,
            level: record.level,
            message: record.message,
            details: {
                error: 'Не удалось сериализовать подробности события.'
            }
        });
    }
}

function createLogger({
    logFile = LOG_FILE,
    fileSystem = fs,
    output = console
} = {}) {
    if (typeof logFile !== 'string' || !logFile.trim()) {
        throw new TypeError('Некорректный путь к файлу журнала.');
    }

    if (
        !fileSystem ||
        typeof fileSystem.mkdir !== 'function' ||
        typeof fileSystem.appendFile !== 'function'
    ) {
        throw new TypeError('Некорректный файловый интерфейс.');
    }

    // У каждого экземпляра своя очередь записи.
    let writeQueue = Promise.resolve();

    function writeToConsole(record) {
        if (!output || typeof output.log !== 'function') {
            return;
        }

        try {
            output.log(
                `[${record.timestamp}] [${record.level}]`,
                record.message
            );

            if (record.details !== null) {
                output.log(record.details);
            }
        } catch {
            // Ошибка консольного вывода не блокирует запись в файл.
        }
    }

    function writeLog(level, message, details = null) {
        if (typeof message !== 'string' || !message.trim()) {
            throw new TypeError(
                'Сообщение журнала должно быть непустой строкой.'
            );
        }

        const record = {
            timestamp: new Date().toISOString(),
            level,
            message: message.trim(),
            details
        };

        writeToConsole(record);

        const serializedRecord = serializeRecord(record);
        const logDirectory = path.dirname(logFile);

        const writeOperation = writeQueue.then(async () => {
            await fileSystem.mkdir(logDirectory, {
                recursive: true
            });

            await fileSystem.appendFile(
                logFile,
                serializedRecord + '\n',
                'utf8'
            );
        });

        // Ошибка одной записи не блокирует следующие записи.
        writeQueue = writeOperation.catch(() => {});

        // Вызывающий код может самостоятельно обработать ошибку.
        return writeOperation;
    }

    return {
        info(message, details = null) {
            return writeLog('INFO', message, details);
        },

        warn(message, details = null) {
            return writeLog('WARN', message, details);
        },

        error(message, details = null) {
            return writeLog('ERROR', message, details);
        },

        async flush() {
            // Ожидает завершения всех операций очереди.
            // Ошибки отдельных записей проверяются через их Promise.
            await writeQueue;
        }
    };
}

const defaultLogger = createLogger();

module.exports = {
    ...defaultLogger,
    createLogger
};





/*
### `src/core/logger.js`

Модуль реализует асинхронное журналирование приложения.

По умолчанию записи сохраняются в `logs/application.log` в формате JSONL (одна JSON-запись на строку). Каждая запись содержит временную метку, уровень, сообщение и дополнительные сведения.

Поддерживаются три уровня журналирования:
- `INFO` — информационные события;
- `WARN` — предупреждения;
- `ERROR` — ошибки.

Функция `createLogger(options)` создаёт независимый экземпляр логгера с собственной очередью записи. Поддерживается подмена пути к файлу, файлового интерфейса и объекта консольного вывода, что позволяет изолированно тестировать журналирование.

Внутренняя функция `writeLog()` проверяет сообщение, формирует запись, выводит её в консоль и ставит асинхронную операцию записи в очередь.

Очередь реализована через цепочку Promise. Ошибка отдельной операции перехватывается при обновлении `writeQueue`, благодаря чему последующие операции могут продолжать выполняться. При этом исходный Promise конкретной записи возвращается вызывающему коду и сохраняет возможность обработки ошибки.

Метод `flush()` ожидает завершения очереди записи.

**Особенности и ограничения:**
- Очередь независима для каждого экземпляра логгера.
- `flush()` не сообщает об ошибках отдельных записей, поскольку они перехватываются в очереди.
- Для обработки ошибок необходимо отслеживать Promise конкретных операций.
- Нет ротации и ограничения размера журнала.
- Нет координации записи между несколькими экземплярами, использующими один файл.
- Нет явной гарантии физической синхронизации данных с накопителем.
- Подробности событий не проходят автоматическую фильтрацию секретных данных.

**Экспорт:** готовый экземпляр `defaultLogger` и фабрика `createLogger()`.

**Связи:** используется `error-handler.js` и другими модулями приложения для записи диагностических и эксплуатационных событий.
*/