const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const moment = require('moment');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const db = new sqlite3.Database('./db.sqlite');

db.run(`CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE,
  name TEXT,
  tag TEXT DEFAULT 'NOVO',
  birthday TEXT,
  total_spent REAL DEFAULT 0,
  points INTEGER DEFAULT 0,
  create_time TEXT
)`);

db.run(`CREATE TABLE IF NOT EXISTS coupon (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT,
  code TEXT,
  discount TEXT,
  valid_time TEXT,
  used INTEGER DEFAULT 0
)`);

db.run(`CREATE TABLE IF NOT EXISTS consumption (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT,
  amount REAL,
  points_added INTEGER,
  consume_time TEXT
)`);

db.run(`CREATE TABLE IF NOT EXISTS schedule_task (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tag TEXT,
  msg TEXT,
  time TEXT,
  active INTEGER DEFAULT 1
)`);

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: { args: ['--no-sandbox', '--disable-setuid-sandbox'] }
});

client.on('qr', (qrCode) => {
  qrcode.generate(qrCode, { small: true });
  console.log('====== 扫描二维码登录店铺WhatsApp ======');
});

client.on('ready', () => {
  console.log('✅ WhatsApp 登录成功，系统永久在线');
});

client.on('message', async message => {
  const phone = message.from.split('@')[0];
  const name = message._notifyName || 'Cliente';
  const nowTime = moment().format('YYYY-MM-DD HH:mm:ss');

  db.get(`SELECT * FROM customers WHERE phone = ?`, [phone], (err, row) => {
    if (!row) {
      db.run(`INSERT INTO customers (phone,name,tag,create_time) VALUES (?,?,?,?)`,
        [phone, name, 'NOVO', nowTime]);
      
      const welcomeMsg = `Olá ${name}! Seja muito bem-vindo(a) à nossa loja 🛍️
✅ Desconto 15% liberado! Código: WELCOME15
🎁 Ofertas exclusivas só aqui no WhatsApp
⏰ Válido por 7 dias`;
      message.reply(welcomeMsg);

      db.run(`INSERT INTO coupon (phone,code,discount,valid_time) VALUES (?,?,?,?)`,
        [phone, 'WELCOME15', '15%', moment().add(7, 'days').format('YYYY-MM-DD')]);
    }
  });
});

app.post('/api/addConsumption', (req, res) => {
  const { phone, amount } = req.body;
  const pointsAdded = Math.floor(amount);
  const consumeTime = moment().format('YYYY-MM-DD HH:mm:ss');

  db.run(`INSERT INTO consumption (phone,amount,points_added,consume_time) VALUES (?,?,?,?)`,
    [phone, amount, pointsAdded, consumeTime], (err) => {
      if (err) return res.json({ ok: false, msg: 'Erro ao registrar' });

      db.run(`UPDATE customers SET total_spent = total_spent + ?, points = points + ? WHERE phone = ?`,
        [amount, pointsAdded, phone], () => {
          const rebuyMsg = `Obrigado pela compra! 🛍️
Valor: R$${amount.toFixed(2)}
Pontos ganhos: ${pointsAdded}
Cupom 10% OFF próxima compra`;
          client.sendMessage(`${phone}@c.us`, rebuyMsg);
          res.json({ ok: true, msg: 'Registrado com sucesso' });
        });
    });
});

app.get('/api/customers', (req, res) => {
  db.all(`SELECT * FROM customers ORDER BY id DESC`, (err, rows) => {
    res.json(rows);
  });
});

app.get('/api/consumption/:phone', (req, res) => {
  db.all(`SELECT * FROM consumption WHERE phone = ? ORDER BY id DESC`, [req.params.phone], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/updateCustomer', (req, res) => {
  const { phone, tag, birthday } = req.body;
  db.run(`UPDATE customers SET tag = ?, birthday = ? WHERE phone = ?`,
    [tag, birthday, phone], (err) => {
      res.json({ ok: !err, msg: err ? 'Erro' : 'Atualizado' });
    });
});

app.post('/api/sendMsg', async (req, res) => {
  try {
    const { phone, msg } = req.body;
    await client.sendMessage(`${phone}@c.us`, msg);
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: false });
  }
});

app.post('/api/addSchedule', (req, res) => {
  const { tag, msg, time } = req.body;
  db.run(`INSERT INTO schedule_task (tag,msg,time) VALUES (?,?,?)`,
    [tag, msg, time], (err) => {
      res.json({ ok: !err, msg: err ? 'Erro' : 'Agendado' });
    });
});

app.get('/api/schedules', (req, res) => {
  db.all(`SELECT * FROM schedule_task ORDER BY id DESC`, (err, rows) => {
    res.json(rows);
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ 系统运行中 端口:${PORT}`);
});

client.initialize();