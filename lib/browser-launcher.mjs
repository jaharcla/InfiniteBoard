import {existsSync} from 'node:fs';
import {chromium} from '@playwright/test';

function installedBrowser(){
 const paths=[process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,process.env.CHROME_PATH,process.env.CHROME_BIN,process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':null,process.platform==='win32'?'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe':null].filter(Boolean);
 return paths.find(path=>existsSync(path));
}
export function launchBrowser(options={}){const executablePath=installedBrowser();return chromium.launch({...options,...(executablePath?{executablePath}:{})})}
