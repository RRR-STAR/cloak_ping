const { getChannelFromFirestore } = require('./dist/server.cjs');
async function test() {
  console.log("Testing...");
  try {
     // I don't export getChannelFromFirestore from server.cjs. Let me just test fetching a non-existent channel from firestore.
  } catch(e) {
  }
}
test();
