async function test() {
  const res = await fetch('https://ntfy.sh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: 'test_cloak_ping_999',
      title: 'Test Delivery',
      message: 'It works'
    })
  });
  console.log(await res.text());
}
test();
