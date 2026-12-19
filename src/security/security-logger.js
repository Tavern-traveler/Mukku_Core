
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LOG_DIRECTORY = path.join(
    __dirname,
    '..',
    '..',
    'logs'
);

const LOG_FILE = path.join(
    LOG_DIRECTORY,
    'security.log'
);

function writeSecurityLog(event, details = {}, logFile = LOG_FILE) {
    if (typeof event !== 'string' || !event.trim()) {
        throw new Error('Название события безопасности обязательно.');
    }

    if (typeof logFile !== 'string' || !logFile.trim()) {
        throw new Error('Некорректный путь к файлу журнала.');
    }

    const record = {
        timestamp: new Date().toISOString(),
        event: event.trim(),
        details
    };

    const directory = path.dirname(logFile);

    fs.mkdirSync(directory, { recursive: true });

    fs.appendFileSync(
        logFile,
        JSON.stringify(record) + '\n',
        'utf8'
    );
}

module.exports = {
    writeSecurityLog
};



