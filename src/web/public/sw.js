// Shows reminders. It does not cache anything: the chain is only true live.
self.addEventListener("push", (event) => {
  const { title, body, tag, stop } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body, tag, icon: "/icons/icon-192.png", actions: [{ action: "stop", title: stop }],
    }),
  );
});

async function stopReminders() {
  const subscription = await self.registration.pushManager.getSubscription();
  if (!subscription) return;
  const api = new URL(self.location.href).searchParams.get("api") ?? "";
  await fetch(`${api}/api/push/unsubscribe`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(event.action === "stop" ? stopReminders() : self.clients.openWindow("/"));
});
