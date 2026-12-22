const root = document.querySelector("#servers");
const button = document.querySelector("#connect");
const message = document.querySelector("#message");
const accountPanel = document.querySelector("#account-panel");
const accountId = document.querySelector("#account-id");
const subscriptionState = document.querySelector("#subscription-state");
const claimButton = document.querySelector("#claim-subscription");
const channelLink = document.querySelector("#channel-link");
let selected = null;
let telegramInitData = "";

async function loadServers(){
  try{
    const response = await fetch("/api/servers");
    if(!response.ok) throw new Error();
    const data = await response.json();
    root.innerHTML = "";
    data.servers.forEach(server => {
      const item = document.createElement("button");
      item.className = "server"; item.type = "button";
      item.innerHTML = '<span class="flag"></span><span class="server-info"><b></b><small></small></span><span class="tag">СКОРО</span>';
      item.querySelector(".flag").textContent = server.flag;
      item.querySelector(".server-info b").textContent = server.name;
      item.querySelector(".server-info small").textContent = server.city;
      item.addEventListener("click", () => {
        selected = server.id;
        document.querySelectorAll(".server").forEach(el => el.classList.remove("selected"));
        item.classList.add("selected"); button.disabled = false;
        button.textContent = "Проверить готовность";
        message.textContent = "Выбрана локация: " + server.name + ". Подключения пока не запущены.";
      });
      root.appendChild(item);
    });
  }catch{ root.textContent = "Не удалось загрузить список серверов."; }
}

async function loadAccount(){
  const response = await fetch("/api/account", {headers:{"X-Telegram-Init-Data":telegramInitData}});
  const data = await response.json();
  accountPanel.hidden = false;
  if(!response.ok){ subscriptionState.textContent = data.error || "Аккаунт пока недоступен."; claimButton.disabled = true; return; }
  accountId.textContent = data.account.id;
  if(data.subscription.active){
    subscriptionState.textContent = "Подписка активна до " + new Date(data.subscription.accessUntil).toLocaleDateString("ru-RU");
    claimButton.hidden = true;
  }else if(data.subscription.trialAlreadyGranted){
    subscriptionState.textContent = "Пробный месяц уже использован. Доступ закончился или ожидает продления.";
    claimButton.disabled = true;
  }else if(!data.channel.configured){
    subscriptionState.textContent = "Аккаунт создан. Обязательный канал ещё не настроен.";
    claimButton.disabled = true;
  }else{
    subscriptionState.textContent = "Подпишись на канал и нажми кнопку проверки.";
    channelLink.href = data.channel.url; channelLink.hidden = false;
    claimButton.disabled = false;
  }
}
claimButton.addEventListener("click", async () => {
  claimButton.disabled = true; claimButton.textContent = "Проверяем подписку…";
  try{
    const response = await fetch("/api/claim-subscription",{method:"POST",headers:{"X-Telegram-Init-Data":telegramInitData}});
    const data = await response.json();
    subscriptionState.textContent = data.granted
      ? "Готово! Подписка на 30 дней активна до " + new Date(data.accessUntil).toLocaleDateString("ru-RU")
      : (data.error || "Не удалось выдать подписку.");
    if(data.granted || response.status === 409) claimButton.hidden = true;
    else claimButton.disabled = false;
  }catch{ subscriptionState.textContent = "Ошибка проверки. Попробуй ещё раз."; claimButton.disabled = false; }
  claimButton.textContent = "Проверить подписку";
});
async function verifyTelegramSession(){
  const webApp = window.Telegram?.WebApp;
  if(!webApp) { message.textContent = "Открой NERIVA через Telegram-бота."; return; }
  webApp.ready(); webApp.expand(); telegramInitData = webApp.initData || "";
  if(!telegramInitData){ message.textContent = "Открой NERIVA через Telegram-бота для входа."; return; }
  try{
    const response = await fetch("/api/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:telegramInitData})});
    const data = await response.json();
    if(data.authenticated){ message.textContent = "Аккаунт Telegram подтверждён. Твой ID и подписка — ниже."; await loadAccount(); }
    else {
      const reasons = {
        missing_init_data: "Telegram не передал данные входа. Нужно открыть именно кнопку приложения в боте.",
        payload_too_large: "Данные Telegram слишком большие для проверки.",
        duplicate_fields: "Telegram передал повторяющиеся поля авторизации.",
        hash_missing_or_invalid: "В данных Telegram отсутствует корректная подпись.",
        auth_date_invalid_or_expired: "Данные входа Telegram устарели. Полностью закрой и заново открой приложение.",
        hash_mismatch: "Подпись Telegram не совпала. Вероятно, в Railway задан токен не того бота или старый токен.",
        user_invalid: "Telegram не передал корректный профиль пользователя."
      };
      message.textContent = reasons[data.reason] || data.error || "Не удалось подтвердить профиль Telegram.";
    }
  }catch{ message.textContent = "Не удалось проверить вход через Telegram."; }
}
button.addEventListener("click", async () => {
  if(!selected) return;
  button.disabled = true; button.textContent = "Проверяем…";
  try{
    const response = await fetch("/api/connect",{method:"POST",headers:{"Content-Type":"application/json","X-Telegram-Init-Data":telegramInitData},body:JSON.stringify({serverId:selected})});
    const data = await response.json(); message.textContent = data.error || "Подключение пока недоступно.";
  }catch{ message.textContent = "Ошибка связи с сервером. Попробуй позже."; }
  button.disabled = false; button.textContent = "Проверить готовность";
});
loadServers(); verifyTelegramSession();
