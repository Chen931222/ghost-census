// Screenshot for the README: the Kew drawer at desktop width.
import { createRequire } from 'node:module';
const require = createRequire('G:/Projects/_design-check/package.json');
const puppeteer = require('puppeteer');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 860, deviceScaleFactor: 1.5 });
await p.goto('http://localhost:5192/?place=kew', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 1500));
await p.screenshot({ path: 'docs/drawer.png' });
await b.close();
console.log('ok');
