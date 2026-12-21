const crypto=require('node:crypto')
function wrap(key,phrase){
  if(key.length!==32||!phrase)throw Error('Missing key or passphrase')
  const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12)
  const derived=crypto.pbkdf2Sync(phrase,salt,1200000,32,'sha256')
  const cipher=crypto.createCipheriv('aes-256-gcm',derived,iv)
  return Buffer.concat([salt,iv,cipher.update(key),cipher.final(),cipher.getAuthTag()])
}
module.exports=wrap
if(require.main===module){
  const fs=require('node:fs')
  const key=Buffer.from(fs.readFileSync('../dashboard-unlock.key','utf8').trim(),'hex')
  const phrase=fs.readFileSync(0,'utf8').trim()
  fs.writeFileSync('docs/unlock.bin',wrap(key,phrase))
}
