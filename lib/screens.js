import { fail, update } from './model.js';
export function requireScreen(data,id) {
  if (!data.screens.some(sc=>sc.id===id)) fail('Screen not found.',404);
}
export function publicScreen({approval,...sc}) {return sc;}
export function applyCommand(data,cmd,id) {
  if (['licence','activateScreen','requestScreen','paymentTicket'].includes(cmd.action))
    fail('Screen licensing has been retired.',410);
  return update(data,cmd,id);
}
export function pausedFeed(message) {
  return {paused:message,revision:'paused-'+message,items:[{mime:'text/plain',text:message,seconds:60}],adverts:[],display:{},regions:{}};
}
