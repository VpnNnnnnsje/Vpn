const root = document.querySelector("#servers");
const button = document.querySelector("#connect");
const message = document.querySelector("#message");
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
      item.className = "server";
      item.type = "button";
      item.innerHTML = '<span class="flag"></span><span class="server-info"><b></b><small></small></span><span class="tag"></span>';
      item.querySelector(".flag").textContent = server.flag;
      item.querySelector(".server-info b").textContent = server.name;
      item.querySelector(".server-info small").textContent = server.city;
      item.querySelector(".tag").textContent = "СКОРО";
      item.addEventListener("click", () => {
        selected = server.id;
        document.querySelectorAll(".server").forEach(el => el.classList.remove("selected"));
        item.classList.add("selected");
        button.disabled = false;
        button.textContent = "Проверить готовность";
        message.textContent = "Выбрана локация: " + server.name + ". Подключения пока не запущены.";
      });
      root.appendChild(item);
    });
  }catch{
    root.textContent = "Не удалось загрузить список серверов.";
  }
}

async function verifyTelegramSession(){
  const webApp = window.Telegram?.WebApp;
  if(!webApp) return;
  webApp.ready();
  webApp.expand();
  telegramInitData = webApp.initData || "";
  if(!telegramInitData){
    message.textContent = "Открой NERIVA через Telegram-бота для входа.";
    return;
  }
  try{
    const response = await fetch("/api/session", {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({initData:webApp.initData})
    });
    const data = await response.json();
    if(data.authenticated){
      message.textContent = "Добро пожаловать, " + (data.user.first_name || "пользователь") + ". Выбери сервер.";
    }else{
      message.textContent = data.error || "Не удалось подтвердить профиль Telegram.";
    }
  }catch{
    message.textContent = "Не удалось проверить вход через Telegram.";
  }
}

button.addEventListener("click", async () => {
  if(!selected) return;
  button.disabled = true;
  button.textContent = "Проверяем…";
  try{
    const response = await fetch("/api/connect", {
      method:"POST",
      headers:{"Content-Type":"application/json","X-Telegram-Init-Data":telegramInitData},
      body:JSON.stringify({serverId:selected})
    });
    const data = await response.json();
    message.textContent = data.error || "Подключение пока недоступно.";
  }catch{
    message.textContent = "Ошибка связи с сервером. Попробуй позже.";
  }
  button.disabled = false;
  button.textContent = "Проверить готовность";
});

loadServers();
verifyTelegramSession();
