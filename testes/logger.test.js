
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createLogger } = require('../src/core/logger');

async function createTempLogPath() {
    const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), 'micky-application-test-')
    );

    return {
        directory,
        file: path.join(directory, 'application.log')
    };
}

async function removeTempDirectory(directory) {
    await fs.rm(directory, {
        recursive: true,
        force: true
    });
}

test('Запись события создаёт файл журнала', async () => {
    const temp = await createTempLogPath();

    try {
        const logger = createLogger({
            logFile: temp.file,
            output: null
        });

        await logger.info('Проверка журнала');

        assert.equal(
            await fs.stat(temp.file).then(() => true),
            true
        );
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('Запись содержит корректный JSON', async () => {
    const temp = await createTempLogPath();

    try {
        const logger = createLogger({
            logFile: temp.file,
            output: null
        });

        await logger.info('Проверка', {
            module: 'test',
            value: 42
        });

        const content = await fs.readFile(temp.file, 'utf8');
        const record = JSON.parse(content.trim());

        assert.equal(record.level, 'INFO');
        assert.equal(record.message, 'Проверка');
        assert.equal(record.details.module, 'test');
        assert.equal(record.details.value, 42);
        assert.ok(!Number.isNaN(Date.parse(record.timestamp)));
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('Несколько событий записываются в правильном порядке', async () => {
    const temp = await createTempLogPath();

    try {
        const logger = createLogger({
            logFile: temp.file,
            output: null
        });

        await Promise.all([
            logger.info('Первое событие'),
            logger.warn('Второе событие'),
            logger.error('Третье событие')
        ]);

        const lines = (await fs.readFile(temp.file, 'utf8'))
            .trim()
            .split('\n');

        assert.equal(lines.length, 3);

        assert.equal(
            JSON.parse(lines[0]).message,
            'Первое событие'
        );

        assert.equal(
            JSON.parse(lines[1]).message,
            'Второе событие'
        );

        assert.equal(
            JSON.parse(lines[2]).message,
            'Третье событие'
        );
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('Пустое сообщение журнала отклоняется', () => {
    const logger = createLogger({
        logFile: path.join(os.tmpdir(), 'unused-micky-log.log'),
        output: null
    });

    assert.throws(
        () => logger.info('   '),
        /Сообщение журнала/
    );
});

test('Несериализуемые подробности заменяются резервным сообщением', async () => {
    const temp = await createTempLogPath();

    try {
        const logger = createLogger({
            logFile: temp.file,
            output: null
        });

        const circular = {};
        circular.self = circular;

        await logger.error('Ошибка сериализации', circular);

        const content = await fs.readFile(temp.file, 'utf8');
        const record = JSON.parse(content.trim());

        assert.equal(record.message, 'Ошибка сериализации');

        assert.equal(
            record.details.error,
            'Не удалось сериализовать подробности события.'
        );
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('Ошибка одной записи не блокирует последующие записи', async () => {
    const temp = await createTempLogPath();

    try {
        let attempts = 0;

        const fileSystem = {
            mkdir: (...args) => fs.mkdir(...args),

            appendFile(...args) {
                attempts += 1;

                if (attempts === 1) {
                    return Promise.reject(
                        new Error('Тестовый сбой записи')
                    );
                }

                return fs.appendFile(...args);
            }
        };

        const logger = createLogger({
            logFile: temp.file,
            fileSystem,
            output: null
        });

        await assert.rejects(
            logger.info('Неудачная запись'),
            /Тестовый сбой записи/
        );

        await logger.info('Успешная запись');

        await logger.flush();

        const content = await fs.readFile(temp.file, 'utf8');
        const record = JSON.parse(content.trim());

        assert.equal(attempts, 2);
        assert.equal(record.message, 'Успешная запись');
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('flush ожидает завершения очереди записи', async () => {
    const temp = await createTempLogPath();

    try {
        const logger = createLogger({
            logFile: temp.file,
            output: null
        });

        const firstWrite = logger.info('Первое событие');
        const secondWrite = logger.info('Второе событие');

        await logger.flush();

        await Promise.all([firstWrite, secondWrite]);

        const lines = (await fs.readFile(temp.file, 'utf8'))
            .trim()
            .split('\n');

        assert.equal(lines.length, 2);
    } finally {
        await removeTempDirectory(temp.directory);
    }
});

test('Экземпляры журнала имеют независимые очереди и файлы', async () => {
    const firstTemp = await createTempLogPath();
    const secondTemp = await createTempLogPath();

    try {
        const firstLogger = createLogger({
            logFile: firstTemp.file,
            output: null
        });

        const secondLogger = createLogger({
            logFile: secondTemp.file,
            output: null
        });

        await Promise.all([
            firstLogger.info('Первый журнал'),
            secondLogger.info('Второй журнал')
        ]);

        const firstRecord = JSON.parse(
            (await fs.readFile(firstTemp.file, 'utf8')).trim()
        );

        const secondRecord = JSON.parse(
            (await fs.readFile(secondTemp.file, 'utf8')).trim()
        );

        assert.equal(firstRecord.message, 'Первый журнал');
        assert.equal(secondRecord.message, 'Второй журнал');
    } finally {
        await removeTempDirectory(firstTemp.directory);
        await removeTempDirectory(secondTemp.directory);
    }
});
