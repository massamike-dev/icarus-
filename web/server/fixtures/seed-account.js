// Test-only fixture creation. Production registration always uses email proof.
// These pre-existing users deliberately bypass signup only inside isolated tests.
import {randomUUID} from 'node:crypto';
import {hashPassword,issueToken} from '../auth.js';
export async function seedAccount(store,{email,password,name='Tester'},{secret='test-secret-at-least-32-characters',verified=true}={}){
  const date=new Date().toISOString(), id=randomUUID();
  const account={id,email,name,passwordHash:hashPassword(password),createdAt:date,...(verified?{recoveryEmailVerifiedAt:date,recoveryEmailVerifiedFor:email}:{})};
  await store.update(d=>{d.users.push(account);});
  return {token:issueToken(id,secret),user:{id,email,name}};
}
