const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');

function createWorkerStarter({probe,launch,now=()=>performance.now(),wait=delay}) {
  let pending;

  async function start() {
    const state=await probe();
    if (state==='ready') return;
    if (state==='absent') launch();

    const deadline=now()+60_000;
    while (now()<deadline) {
      await wait(Math.min(250,deadline-now()));
      if (await probe()==='ready') return;
    }
    throw new Error('Server belum siap setelah 60 detik. Periksa worker.log.');
  }

  return function ensureWorker() {
    pending ??= start().finally(()=>{pending=undefined;});
    return pending;
  };
}

module.exports={createWorkerStarter};
