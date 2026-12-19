
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { writeSecurityLog } = require('../src/security/security-logger');

function createTempLogPath() {
    const directory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'micky-security-test-')
    );

    return {
        directory,
        file: path.join(directory, 'security.log')
    };
}

test('Запись события создаёт файл журнала', () => {
    const temp = createTempLogPath();

    try {
        writeSecurityLog(
            'test.event',
            { message: 'Проверка' },
            temp.file
        );

        assert.equal(fs.existsSync(temp.file), true);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('Запись содержит корректный JSON', () => {
    const temp = createTempLogPath();

    try {
        writeSecurityLog(
            'test.event',
            { permission: 'file.read' },
            temp.file
        );

        const lines = fs.readFileSync(temp.file, 'utf8')
            .trim()
            .split('\n');

        const record = JSON.parse(lines[0]);

        assert.equal(record.event, 'test.event');
        assert.equal(record.details.permission, 'file.read');
        assert.ok(!Number.isNaN(Date.parse(record.timestamp)));
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('Несколько событий добавляются в конец журнала', () => {
    const temp = createTempLogPath();

    try {
        writeSecurityLog('first.event', {}, temp.file);
        writeSecurityLog('second.event', {}, temp.file);

        const lines = fs.readFileSync(temp.file, 'utf8')
            .trim()
            .split('\n');

        assert.equal(lines.length, 2);
        assert.equal(JSON.parse(lines[0]).event, 'first.event');
        assert.equal(JSON.parse(lines[1]).event, 'second.event');
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('Пустое название события отклоняется', () => {
    const temp = createTempLogPath();

    try {
        assert.throws(
            () => writeSecurityLog('   ', {}, temp.file),
            /Название события/
        );
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});

test('Некорректный путь к журналу отклоняется', () => {
    assert.throws(
        () => writeSecurityLog('test.event', {}, ''),
        /путь к файлу журнала/
    );
});

test('Несериализуемые данные не записываются', () => {
    const temp = createTempLogPath();

    try {
        const circular = {};
        circular.self = circular;

        assert.throws(
            () => writeSecurityLog('test.event', circular, temp.file)
        );

        assert.equal(fs.existsSync(temp.file), false);
    } finally {
        fs.rmSync(temp.directory, { recursive: true, force: true });
    }
});
