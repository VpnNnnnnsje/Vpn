const root = document.querySelector("#servers");
const button = document.querySelector("#connect");
const message = document.querySelector("#message");
let selected = null;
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
      item.querySelector(".tag").textContent = server.type === "gaming" ? "GAMING" : "STANDARD";
      item.addEventListener("click", () => {
        selected = server.id;
        document.querySelectorAll(".server").forEach(el => el.classList.remove("selected"));
        item.classList.add("selected");
        button.disabled = false;
        button.textContent = "Продолжить";
        message.textContent = "Выбрана локация: " + server.name;
      });
      root.appendChild(item);
    });
  }catch{root.textContent="Не удалось загрузить список серверов.";}
}
button.addEventListener("click", async () => {
  if(!selected) return;
  button.disabled = true;
  button.textContent = "Проверяем…";
  try{
    const response = await fetch("/api/connect",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({serverId:selected})});
    const data = await response.json();
    message.textContent = data.error || "Подключение пока недоступно.";
  }catch{message.textContent="Ошибка связи с сервером. Попробуй позже.";}
  button.disabled = false;
  button.textContent = "Продолжить";
});
if(window.Telegram?.WebApp){Telegram.WebApp.ready();Telegram.WebApp.expand();}
loadServers();
