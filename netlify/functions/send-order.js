exports.handler = async (event, context) => {
  console.log(">>> Запуск функции send-order");
  
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_TG_ID = process.env.ADMIN_TG_ID;

  if (!BOT_TOKEN || !ADMIN_TG_ID) {
    console.error("ОШИБКА: Не заданы BOT_TOKEN или ADMIN_TG_ID в настройках Netlify!");
    return { statusCode: 500, body: JSON.stringify({ error: "Missing Env Vars" }) };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  try {
    const { user, cart, total, date } = JSON.parse(event.body);
    let message = `🔔 НОВЫЙ ЗАКАЗ!\n\nКлиент: @${user.username}\nДата: ${date}\n\n`;
    cart.forEach(item => message += `• ${item.title} — ${item.qty} шт.\n`);
    message += `\n💰 Итого: ${total} BYN`;

    console.log("Отправляем в ТГ...");
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: ADMIN_TG_ID, text: message })
    });

    const data = await response.json();
    console.log("Ответ от Telegram:", data);

    if (!response.ok) {
      throw new Error("Telegram API error: " + JSON.stringify(data));
    }

    return { statusCode: 200, body: JSON.stringify({ success: true }) };
  } catch (error) {
    console.error("ОШИБКА В ФУНКЦИИ:", error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};
