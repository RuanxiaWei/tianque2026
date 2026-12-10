import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage();
const r = await page.evaluate(() => {
  const v = document.createElement('video');
  return {
    avcHigh: v.canPlayType('video/mp4; codecs="avc1.640028"'),
    avc51: v.canPlayType('video/mp4; codecs="avc1.640033"'),
    mp4: v.canPlayType('video/mp4'),
  };
});
console.log('canPlayType:', JSON.stringify(r));
await browser.close();
