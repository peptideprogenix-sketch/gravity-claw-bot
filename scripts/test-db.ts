import { initDb, saveMessage, getRecentMessages, storeMemory, searchMemories } from '../src/db';

console.log("=== Testing Database & FTS5 ===");

initDb();

console.log("\n1. Testing Conversation Storage:");
saveMessage("user", "Hello, who are you?");
saveMessage("assistant", "I am Gravity Claw.");
saveMessage("user", "What can you do?");
saveMessage("assistant", "I can remember things.");

const history = getRecentMessages(3);
console.log("Last 3 messages:", history);

console.log("\n2. Testing Memory Storage & FTS5:");
storeMemory("User's favorite color is neon green.");
storeMemory("User's birthday is October 15th.");
storeMemory("Server requires ssh port 2222.");

console.log("Searching for 'color':");
const search1 = searchMemories("color");
console.log(search1);

console.log("Searching for 'birthday':");
const search2 = searchMemories("birthday");
console.log(search2);

console.log("Searching for 'laptop':");
const search3 = searchMemories("laptop");
console.log(search3);

console.log("\nDone!");
