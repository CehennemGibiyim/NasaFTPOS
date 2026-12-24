import {start,S} from './lib.mjs';const{b,p,dock,sh}=await start();const W=n=>p.locator(`section[aria-label="${n}"]`);
// kimlik: localStorage temizlenince cerez devreye girmeli
await p.evaluate(()=>localStorage.clear());await p.reload();await p.waitForTimeout(3500);
await dock('Dosyalar');await p.waitForTimeout(1200);await W('Arşiv kökü').locator('button[aria-label="Yer imine ekle"]').first().click();await p.waitForTimeout(800);
const notice=await p.locator('[role=alert]').count();console.log('hata bildirimi:',notice);
await dock('İzleyici');await p.waitForTimeout(1500);console.log('kimlik:',await W('Sistem İzleyici').getByTitle(/^[0-9a-f]{32}$/).first().textContent());await p.screenshot({path:S+'i1.png'});
// kataloglar
await dock('Kataloglar');await p.waitForTimeout(9000);await W('HEASARC katalogları').getByLabel('Kataloglarda ara').fill('sao');await p.waitForTimeout(600);console.log('katalog:',(await W('HEASARC katalogları').locator('ul').innerText()).slice(0,200));await W('HEASARC katalogları').locator('ul button').first().click();await p.waitForTimeout(4000);console.log('metin:',(await p.locator('section[aria-label] pre').last().innerText()).slice(0,150));await p.screenshot({path:S+'i2.png'});
// yeni araclar
await dock('Terminal');
for(const c of ['ftmgtime ingtis="sample.table.fits[GTI], sample.table.fits[GTI]" outgti=t.gti','ftlist t.gti T rows=1-3','ftcmpheap'])console.log('>>',(await sh(c)).slice(-260));
await b.close();
