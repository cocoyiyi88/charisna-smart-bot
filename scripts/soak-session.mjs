export async function readSoakDashboard(read,login) {
  try {return await read();}
  catch(error) {
    if (error.status!==401) throw error;
    await login();
    return read();
  }
}
