export function fileBase64(file:File):Promise<string> {
  if (file.size>2*1024*1024) return Promise.reject(new Error('Ukuran file maksimal 2 MiB.'));
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('File gagal dibaca.'));
    reader.readAsDataURL(file);
  });
}
