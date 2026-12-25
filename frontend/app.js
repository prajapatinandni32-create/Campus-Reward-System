import { ethers } from "ethers";

// Contract deployed on Sepolia
const CONTRACT_ADDRESS = "0x554Bf98E41e07a06820fA670C7B6223B5614758e";
const CHAIN_ID = 11155111n;

// ABI: the list of contract functions the website uses
const ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address, address) view returns (uint256)",
  "function transfer(address, uint256) returns (bool)",
  "function approve(address, uint256) returns (bool)",
  "function transferFrom(address, address, uint256) returns (bool)"
];

const $ = (id) => document.getElementById(id);
let connected = false;
let contract; // used to call the token
let account;  // connected wallet address

function showMessage(text, type = "") {
  $("message").textContent = text;
  $("message").className = type;
}

// Clears the screen and the app's connection state
function reset(text = "Wallet disconnected.", type = "") {
  connected = false;
  ["address", "network", "token", "supply", "balance"].forEach((id) => ($(id).textContent = "-"));
  $("connectBtn").hidden = false;
  $("disconnectBtn").hidden = true;
  showMessage(text, type);
}

async function connectWallet() {
  if (!window.ethereum) return reset("MetaMask is not installed.", "error");
  try {
    // Ask MetaMask to move to Sepolia before connecting
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
    const provider = new ethers.BrowserProvider(window.ethereum); // reads the chain
    await provider.send("eth_requestAccounts", []);              // asks permission
    const signer = await provider.getSigner();                   // selected account
    const address = await signer.getAddress();
    const { chainId } = await provider.getNetwork();

    if (chainId !== CHAIN_ID) return reset("Wrong network. Switch MetaMask to Sepolia.", "error");
    if ((await provider.getCode(CONTRACT_ADDRESS)) === "0x") {
      return reset("No contract found at this address.", "error");
    }

    contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
    const [name, symbol, decimals, supply, balance] = await Promise.all([
      contract.name(), contract.symbol(), contract.decimals(),
      contract.totalSupply(), contract.balanceOf(address)
    ]);

    $("address").textContent = address;
    $("network").textContent = `Sepolia (${chainId})`;
    $("token").textContent = `${name} (${symbol})`;
    $("supply").textContent = `${ethers.formatUnits(supply, decimals)} ${symbol}`;
    $("balance").textContent = `${ethers.formatUnits(balance, decimals)} ${symbol}`;
    account = address;
    connected = true;
    $("connectBtn").hidden = true;
    $("disconnectBtn").hidden = false;
    showMessage("Wallet connected.", "success");
  } catch (error) {
    console.error(error);
    const rejected = error.code === 4001 || error.code === "ACTION_REJECTED" || error.error?.code === 4001;
    reset(rejected ? "Connection request rejected." : "Could not connect. Check MetaMask and your internet.", "error");
  }
}

// Checks that an input is a real wallet address
function readAddress(value) {
  const text = value.trim();
  if (!ethers.isAddress(text)) throw new Error("Invalid wallet address.");
  return ethers.getAddress(text);
}

// Converts "10" into token units and rejects zero or bad input
function readAmount(value) {
  let amount;
  try { amount = ethers.parseUnits(value.trim(), 18); }
  catch { throw new Error("Enter a valid amount."); }
  if (amount <= 0n) throw new Error("Amount must be greater than zero.");
  return amount;
}

// History is kept only while this browser tab is open
const loadHistory = () => JSON.parse(sessionStorage.getItem("crsSepoliaHistory") || "[]");
const short = (text) => (text ? `${text.slice(0, 6)}...${text.slice(-4)}` : "-");

function showHistory() {
  $("history").replaceChildren(...loadHistory().map((item) => {
    const row = document.createElement("tr");
    [item.type, short(item.from), short(item.to), item.amount, item.category, short(item.hash), item.status]
      .forEach((value, i) => {
        const cell = row.insertCell();
        cell.textContent = value;
        if (i === 5 && item.hash) { // link to Etherscan
          const link = document.createElement("a");
          link.href = `https://sepolia.etherscan.io/tx/${item.hash}`;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = value;
          cell.replaceChildren(link);
        }
      });
    return row;
  }));
}

function addHistory(item) {
  sessionStorage.setItem("crsSepoliaHistory", JSON.stringify([item, ...loadHistory()].slice(0, 20)));
  showHistory();
}

// Sends a transaction, waits for it, records it, then refreshes the balance
async function send(method, args, category = "-") {
  const delegated = method === "transferFrom";
  const amount = args[args.length - 1];
  const item = {
    type: category !== "-" ? "Reward" : method === "approve" && amount === 0n ? "revoke" : method,
    from: delegated ? args[0] : account,
    to: delegated ? args[1] : args[0],
    amount: ethers.formatUnits(amount, 18), category, hash: ""
  };
  showMessage("Confirm the transaction in MetaMask...");
  try {
    const tx = await contract[method](...args);
    item.hash = tx.hash;
    showMessage("Waiting for confirmation...");
    await tx.wait();
  } catch (error) {
    addHistory({ ...item, status: "Failed or rejected" });
    throw error;
  }
  addHistory({ ...item, status: "Confirmed" });
  await connectWallet();
  showMessage(`Success. Transaction hash: ${item.hash}`, "success");
}

function showError(error) {
  console.error(error);
  const rejected = error.code === "ACTION_REJECTED" || error.code === 4001;
  showMessage(rejected ? "Transaction rejected in MetaMask." : error.error?.message || error.info?.error?.message || error.shortMessage || error.message, "error");
}

async function requireBalance(owner, amount) {
  if ((await contract.balanceOf(owner)) < amount) throw new Error("Insufficient balance.");
}

// What each form does
const actions = {
  async transfer(data) {
    const to = readAddress(data.to), amount = readAmount(data.amount);
    await requireBalance(account, amount);
    await send("transfer", [to, amount]);
  },
  async lookup(data) {
    const balance = await contract.balanceOf(readAddress(data.who));
    showMessage(`Balance: ${ethers.formatUnits(balance, 18)} CRS`, "success");
  },
  async approve(data) {
    await send("approve", [readAddress(data.spender), readAmount(data.amount)]);
  },
  async allowance(data) {
    const left = await contract.allowance(readAddress(data.owner), readAddress(data.spender));
    showMessage(`Remaining allowance: ${ethers.formatUnits(left, 18)} CRS`, "success");
  },
  async transferFrom(data) { // the connected wallet is the spender
    const owner = readAddress(data.owner), to = readAddress(data.to), amount = readAmount(data.amount);
    if ((await contract.allowance(owner, account)) < amount) throw new Error("Insufficient allowance.");
    await requireBalance(owner, amount);
    await send("transferFrom", [owner, to, amount]);
  },
  async revoke(data) {
    await send("approve", [readAddress(data.spender), 0n]);
  }
};

document.querySelectorAll("form").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault(); // stop the page from reloading
    if (!connected) return showMessage("Connect your wallet first.", "error");
    const button = form.querySelector("button");
    button.disabled = true; // prevents double sending
    try {
      await actions[form.id](Object.fromEntries(new FormData(form)));
    } catch (error) {
      showError(error);
    } finally {
      button.disabled = false;
    }
  });
});

// Achievement rewards: preview first, then confirm or cancel
let pending = null;

function clearPreview() {
  pending = null;
  $("preview").hidden = true;
}

$("category").addEventListener("change", () => ($("rewardAmount").value = $("category").value));
["category", "student", "rewardAmount"].forEach((id) => $(id).addEventListener("input", clearPreview));

$("previewBtn").addEventListener("click", () => {
  clearPreview();
  try {
    if (!connected) throw new Error("Connect your wallet first.");
    const to = readAddress($("student").value), amount = readAmount($("rewardAmount").value);
    const category = $("category").selectedOptions[0].text;
    pending = { to, amount, category, from: account };
    $("previewText").textContent = `Send ${ethers.formatUnits(amount, 18)} CRS to ${to} for ${category}?`;
    $("preview").hidden = false;
  } catch (error) {
    showError(error);
  }
});

$("cancelBtn").addEventListener("click", () => {
  clearPreview();
  showMessage("Reward cancelled. No tokens were sent.");
});

$("confirmBtn").addEventListener("click", async () => {
  const reward = pending;
  clearPreview(); // prevents sending the same reward twice
  try {
    if (!connected || !reward || reward.from !== account) throw new Error("Wallet changed. Preview the reward again.");
    await requireBalance(account, reward.amount);
    await send("transfer", [reward.to, reward.amount], reward.category);
  } catch (error) {
    showError(error);
  }
});

showHistory();

$("connectBtn").addEventListener("click", connectWallet);
// Also removes the site permission, so MetaMask asks for an account next time
$("disconnectBtn").addEventListener("click", async () => {
  reset();
  try {
    await window.ethereum.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  } catch (error) {
    console.error(error); // older wallets may not support this
  }
});

// Refresh when the user changes account or network
window.ethereum?.on("accountsChanged", (accounts) => {
  if (!connected) return;
  accounts.length ? connectWallet() : reset();
});
window.ethereum?.on("chainChanged", () => window.location.reload());