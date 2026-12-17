var SHEET_NAME = 'Заказы';
var HEADERS = ['Номер заказа','Дата и время','Набор','Человек','Сумма, ₽','День доставки','Окно','Зона','Адрес','Имя','Телефон','Оплата','Аллергии','Комментарий','Скидка'];
var PLANS = {trial:'Пробный ужин',d3:'3 дня',d5:'5 дней'};

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.website) return out('ok'); // honeypot: бот
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS);
      sh.getRange(1,1,1,HEADERS.length).setFontWeight('bold').setBackground('#F7F1E8');
      sh.setFrozenRows(1);
    }
    sh.appendRow([d.num, new Date(), PLANS[d.plan] || d.plan, d.persons, d.total, d.day, d.slot, d.zone,
      d.addr, d.name, "'" + d.phone, d.pay, d.allergy, d.comment, d.discount || '']);
    return out('ok');
  } catch (err) {
    return out('error');
  } finally {
    lock.releaseLock();
  }
}
function out(s){ return ContentService.createTextOutput(s); }
