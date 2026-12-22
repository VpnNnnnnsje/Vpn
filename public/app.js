const root = document.querySelector("#servers");
const button = document.querySelector("#connect");
const message = document.querySelector("#message");
const accountPanel = document.querySelector("#account-panel");
const accountId = document.querySelector("#account-id");
const telegramId = document.querySelector("#telegram-id");
const accountName = document.querySelector("#account-name");
const accountUsername = document.querySelector("#account-username");
const accountCreated = document.querySelector("#account-created");
const subscriptionState = document.querySelector("#subscription-state");
const claimButton = document.querySelector("#claim-subscription");
const openChannelButton = document.querySelector("#open-channel");
const claimFeedback = document.querySelector("#claim-feedback");
const channelLink = document.querySelector("#channel-link");
const referralLink = document.querySelector("#referral-link");
const copyReferral = document.querySelector("#copy-referral");
const profileOpen = document.querySelector("#profile-open");
const profileClose = document.querySelector("#profile-close");
let selected = null;
let telegramInitData = "";
let accountLoaded = false;

function openAccount(){
  accountPanel.hidden = false;
  accountPanel.setAttribute("aria-hidden","false");
  document.body.classList.add("modal-open");
  if(!accountLoaded && telegramInitData) loadAccount();
}
function closeAccount(){
  accountPanel.hidden = true;
  accountPanel.setAttribute("aria-hidden","true");
  document.body.classList.remove("modal-open");
}
profileOpen.addEventListener("click",openAccount);
profileClose.addEventListener("click",closeAccount);
accountPanel.addEventListener("click",event=>{if(event.target===accountPanel)closeAccount();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!accountPanel.hidden)closeAccount();});

async function loadServers(){
  try{
    const response = await fetch("/api/servers");
    if(!response.ok) throw new Error();
    const data = await response.json();
    root.innerHTML = "";
    data.servers.forEach(server => {
      const item = document.createElement("button");
      item.className = "server"; item.type = "button";
      item.innerHTML = '<span class="flag"></span><span class="server-info"><b></b><small></small></span><span class="tag" title="Ожидает запуска" aria-label="Ожидает запуска">🕒</span>';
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
  try{
    const response = await fetch("/api/account", {headers:{"X-Telegram-Init-Data":telegramInitData}});
    const data = await response.json();
    if(!response.ok){ subscriptionState.textContent = data.error || "Аккаунт пока недоступен."; claimButton.disabled = true; return; }
    accountLoaded = true;
    accountId.textContent = data.account.id;
    telegramId.textContent = data.account.telegramId || data.account.id;
    accountName.textContent = data.account.firstName || "Пользователь NERIVA";
    accountUsername.textContent = data.account.username ? "@"+data.account.username : "Telegram-профиль";
    accountCreated.textContent = data.account.createdAt ? new Date(data.account.createdAt).toLocaleDateString("ru-RU") : "—";
    if(data.subscription.active){
      subscriptionState.textContent = "Активна до " + new Date(data.subscription.accessUntil).toLocaleDateString("ru-RU");
      subscriptionState.className = "subscription-state active";
      claimButton.hidden = true;
      openChannelButton.hidden = true;
      claimFeedback.textContent = "Твоя подписка уже действует.";
    }else if(data.subscription.trialAlreadyGranted){
      subscriptionState.textContent = "Пробный месяц уже использован. Доступ закончился или ожидает продления.";
      claimButton.disabled = true;
      openChannelButton.hidden = true;
      claimFeedback.textContent = "Бесплатный пробный период можно получить только один раз.";
    }else{
      subscriptionState.textContent = "Подпишись на канал и нажми кнопку проверки.";
      channelLink.href = data.channel.url || "https://t.me/NerivaVPN";
      channelLink.hidden = false;
      claimButton.disabled = false;
      openChannelButton.hidden = false;
    }
    if(data.referral?.url){
      referralLink.textContent = data.referral.url;
      copyReferral.disabled = false;
    }else{
      referralLink.textContent = "Ссылка пока недоступна";
    }
  }catch{
    subscriptionState.textContent = "Не удалось загрузить данные аккаунта.";
  }
}
openChannelButton.addEventListener("click",()=>{
  const url = "https://t.me/NerivaVPN";
  const webApp = window.Telegram?.WebApp;
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else window.open(url,"_blank","noopener,noreferrer");
  claimFeedback.textContent = "Подпишись на @NerivaVPN, затем вернись в приложение и нажми «Проверить подписку».";
});
copyReferral.addEventListener("click",async()=>{
  const value=referralLink.textContent;
  try{
    await navigator.clipboard.writeText(value);
    copyReferral.textContent="Скопировано";
    setTimeout(()=>copyReferral.textContent="Копировать",1800);
  }catch{
    const range=document.createRange();range.selectNodeContents(referralLink);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    copyReferral.textContent="Выделено";
  }
});
claimButton.addEventListener("click", async () => {
  claimButton.disabled = true; claimButton.textContent = "Проверяем подписку…";
  try{
    const response = await fetch("/api/claim-subscription",{method:"POST",headers:{"X-Telegram-Init-Data":telegramInitData}});
    const data = await response.json();
    subscriptionState.textContent = data.granted
      ? "Готово! Подписка на 30 дней активна до " + new Date(data.accessUntil).toLocaleDateString("ru-RU")
      : (data.error || "Не удалось выдать подписку.");
    claimFeedback.textContent = data.granted
      ? (data.notificationSent ? "🔥 Подписка активирована! Бот отправил тебе сообщение в Telegram." : "🔥 Подписка активирована! Но бот не смог отправить сообщение — открой @NerivaVPN_bot и нажми /start.")
      : (data.channelUrl && data.error ? "Подпишись на @NerivaVPN, вернись сюда и попробуй снова." : (data.error || "Проверь подписку ещё раз."));
    if(data.granted || response.status === 409){claimButton.hidden = true;accountLoaded=false;await loadAccount();}
    else { claimButton.disabled = false; if (response.status === 403) claimFeedback.textContent = "Подписка пока не найдена. Подпишись на @NerivaVPN и нажми проверку ещё раз."; }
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
    if(data.authenticated){
      message.textContent = "Твой аккаунт Telegram подтверждён. Личный кабинет доступен по иконке справа вверху.";
      await loadAccount();
    }else{
      const reasons = {
        missing_init_data: "Telegram не передал данные входа. Нужно открыть именно кнопку приложения в боте.",
        payload_too_large: "Данные Telegram слишком большие для проверки.",
        duplicate_fields: "Telegram передал повторяющиеся поля авторизации.",
        hash_missing_or_invalid: "В данных Telegram отсутствует корректная подпись.",
        auth_date_invalid_or_expired: "Данные входа Telegram устарели. Полностью закрой и заново открой приложение.",
        hash_mismatch: "Подпись Telegram не совпала. Проверь токен бота в Railway.",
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
