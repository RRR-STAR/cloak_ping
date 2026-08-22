import { getChannelFromFirestore, postMessageToFirestore } from "./src/lib/firestoreService.js";

async function run() {
    console.log(typeof getChannelFromFirestore);
    console.log(typeof postMessageToFirestore);
}
run();
