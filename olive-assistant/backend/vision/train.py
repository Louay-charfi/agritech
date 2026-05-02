"""
Olive Disease CNN v2 — Multi-Source Training
Datasets combined:
  1. habibulbasher01644/olive-leaf-image-dataset   (3 classes, ~3,200 imgs)
  2. techplusmentor/olive-leaf-disease-datasets     (3 classes, ~6,961 imgs)
  3. zeytin/saglamx                                 (healthy only, ~371 imgs)
Model  : EfficientNet-B2 (upgrade from B0)
Tricks : AMP mixed-precision, WeightedRandomSampler, label smoothing,
         3-phase fine-tune (head → top blocks → full)
Output : backend/vision/model.onnx + backend/vision/classes.json
Run    : python -m backend.vision.train
"""

import os, json, time, random
from pathlib import Path
from collections import defaultdict

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
from torchvision import transforms, models
from PIL import Image

# ── Paths ─────────────────────────────────────────────────────────────────────
BASE_DIR  = Path(__file__).resolve().parent
DATA_ROOT = BASE_DIR.parent.parent / "data"   # olive-assistant/data/
MODEL_PATH = BASE_DIR / "model.onnx"
CLASS_PATH = BASE_DIR / "classes.json"

# ── Hyperparameters ────────────────────────────────────────────────────────────
IMG_SIZE      = 224
BATCH_SIZE    = 32
EPOCHS_HEAD   = 5     # freeze backbone, train head only
EPOCHS_TOP    = 8     # unfreeze last 2 blocks + head
EPOCHS_FULL   = 12    # full fine-tune with cosine LR
LR_HEAD       = 2e-3
LR_TOP        = 5e-4
LR_FULL       = 1e-4
LABEL_SMOOTH  = 0.1
VAL_RATIO     = 0.15
DEVICE        = "cuda" if torch.cuda.is_available() else "cpu"

# ── Class definitions ──────────────────────────────────────────────────────────
CLASSES = [
    {"key": "sain",            "ar": "سليم",           "fr": "Sain"},
    {"key": "oeil_de_paon",    "ar": "عين الطاووس",    "fr": "Œil de paon (Spilocaea oleagina)"},
    {"key": "aculus_olearius", "ar": "أكاروس الزيتون", "fr": "Acarien du bourgeon (Aculus olearius)"},
]
CLASS_KEYS = [c["key"] for c in CLASSES]  # index == label integer

# ── Source folders — explicit mapping per class ────────────────────────────────
HABIB = BASE_DIR / "data" / "olive_dataset" / "dataset"
TECH  = DATA_ROOT / "kaggle_techplus" / "Olive_Leaf_Disease_Datasets_After_Preprocessing"
ZEY   = DATA_ROOT / "kaggle_zeytin" / "saglamx"

DATA_SOURCES: dict[str, list[Path]] = {
    "sain": [
        HABIB / "train" / "Healthy",
        HABIB / "test"  / "Healthy",
        TECH  / "Healthy",
        ZEY,
    ],
    "oeil_de_paon": [
        HABIB / "train" / "olive_peacock_spot",
        HABIB / "test"  / "olive_peacock_spot",
        TECH  / "olivepeacockspot",
    ],
    "aculus_olearius": [
        HABIB / "train" / "aculus_olearius",
        HABIB / "test"  / "aculus_olearius",
        TECH  / "Aculus Olive",
    ],
}

MEAN = [0.485, 0.456, 0.406]
STD  = [0.229, 0.224, 0.225]


# ── Transforms ─────────────────────────────────────────────────────────────────
train_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE + 32, IMG_SIZE + 32)),
    transforms.RandomCrop(IMG_SIZE),
    transforms.RandomHorizontalFlip(),
    transforms.RandomVerticalFlip(),
    transforms.RandomRotation(20),
    transforms.ColorJitter(brightness=0.4, contrast=0.4, saturation=0.3, hue=0.08),
    transforms.RandomGrayscale(p=0.05),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
    transforms.RandomErasing(p=0.2, scale=(0.02, 0.15)),
])

val_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
])


# ── Dataset ────────────────────────────────────────────────────────────────────
class OliveDataset(Dataset):
    IMG_EXTS = {".jpg", ".jpeg", ".png", ".bmp"}

    def __init__(self, samples: list[tuple[str, int]], transform):
        self.samples   = samples
        self.transform = transform

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        path, label = self.samples[idx]
        img = Image.open(path).convert("RGB")
        return self.transform(img), label


def build_samples() -> list[tuple[str, int]]:
    """Collect all images from all sources; return (path, label_idx) list."""
    samples   = []
    per_class = defaultdict(int)
    IMG_EXTS  = {".jpg", ".jpeg", ".png", ".bmp"}

    for key, folders in DATA_SOURCES.items():
        label = CLASS_KEYS.index(key)
        for folder in folders:
            if not folder.exists():
                print(f"  [skip] {folder} not found")
                continue
            for fname in os.listdir(folder):
                if Path(fname).suffix.lower() in IMG_EXTS:
                    samples.append((str(folder / fname), label))
                    per_class[key] += 1

    print("Images per class:")
    for key in CLASS_KEYS:
        print(f"  {key:20s}: {per_class[key]:,}")
    print(f"  {'TOTAL':20s}: {len(samples):,}")
    return samples


# ── Train / eval loops ─────────────────────────────────────────────────────────
def train_epoch(model, loader, criterion, optimizer, scaler):
    model.train()
    loss_sum, correct, total = 0.0, 0, 0
    for imgs, labels in loader:
        imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)
        optimizer.zero_grad()
        with torch.cuda.amp.autocast(enabled=(DEVICE == "cuda")):
            out  = model(imgs)
            loss = criterion(out, labels)
        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()
        loss_sum += loss.item() * imgs.size(0)
        correct  += (out.argmax(1) == labels).sum().item()
        total    += imgs.size(0)
    return loss_sum / total, correct / total


def eval_epoch(model, loader, criterion):
    model.eval()
    loss_sum, correct, total = 0.0, 0, 0
    with torch.no_grad():
        for imgs, labels in loader:
            imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)
            out = model(imgs)
            loss_sum += criterion(out, labels).item() * imgs.size(0)
            correct  += (out.argmax(1) == labels).sum().item()
            total    += imgs.size(0)
    return loss_sum / total, correct / total


# ── Training loop helper ───────────────────────────────────────────────────────
def train_phase(name, model, train_loader, val_loader, criterion,
                optimizer, scheduler, epochs, best_state, best_acc):
    print(f"\n── {name} ({epochs} epochs) ──")
    for epoch in range(1, epochs + 1):
        t0 = time.time()
        scaler = torch.cuda.amp.GradScaler(enabled=(DEVICE == "cuda"))
        tl, ta = train_epoch(model, train_loader, criterion, optimizer, scaler)
        vl, va = eval_epoch(model, val_loader, criterion)
        if scheduler:
            scheduler.step()
        star = " ★" if va > best_acc else ""
        print(f"  Ep {epoch:02d}/{epochs} | train {ta:.3f} | val {va:.3f} | {time.time()-t0:.1f}s{star}")
        if va > best_acc:
            best_acc   = va
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
    return best_state, best_acc


# ── Main ───────────────────────────────────────────────────────────────────────
def run():
    print(f"Device: {DEVICE}")
    if DEVICE == "cuda":
        print(f"GPU: {torch.cuda.get_device_name(0)}")

    # Build sample list
    all_samples = build_samples()
    if not all_samples:
        print("No images found — check your dataset paths.")
        return

    # Train / val split (stratified by class)
    random.seed(42)
    random.shuffle(all_samples)
    train_samples, val_samples = [], []
    per_class_samples: dict[int, list] = defaultdict(list)
    for s in all_samples:
        per_class_samples[s[1]].append(s)
    for label, slist in per_class_samples.items():
        n_val = max(1, int(len(slist) * VAL_RATIO))
        val_samples.extend(slist[:n_val])
        train_samples.extend(slist[n_val:])

    print(f"\nSplit: {len(train_samples)} train / {len(val_samples)} val")

    # Weighted sampler to balance classes during training
    label_counts = defaultdict(int)
    for _, lbl in train_samples:
        label_counts[lbl] += 1
    weights = [1.0 / label_counts[lbl] for _, lbl in train_samples]
    sampler = WeightedRandomSampler(weights, num_samples=len(train_samples), replacement=True)

    train_ds = OliveDataset(train_samples, train_tf)
    val_ds   = OliveDataset(val_samples,   val_tf)
    train_loader = DataLoader(train_ds, batch_size=BATCH_SIZE, sampler=sampler,  num_workers=0)
    val_loader   = DataLoader(val_ds,   batch_size=BATCH_SIZE, shuffle=False,    num_workers=0)

    # EfficientNet-B2 with ImageNet weights
    n_classes = len(CLASS_KEYS)
    model = models.efficientnet_b2(weights=models.EfficientNet_B2_Weights.DEFAULT)
    in_features = model.classifier[1].in_features
    model.classifier[1] = nn.Linear(in_features, n_classes)
    model = model.to(DEVICE)
    print(f"\nModel: EfficientNet-B2  ({in_features} -> {n_classes} classes)")

    criterion = nn.CrossEntropyLoss(label_smoothing=LABEL_SMOOTH)
    best_state, best_acc = None, 0.0

    # ── Phase 1: head only ───────────────────────────────────────────────────
    for p in model.features.parameters():
        p.requires_grad = False
    opt1 = torch.optim.Adam(model.classifier.parameters(), lr=LR_HEAD)
    best_state, best_acc = train_phase(
        "Phase 1 — head only", model, train_loader, val_loader,
        criterion, opt1, None, EPOCHS_HEAD, best_state, best_acc
    )

    # ── Phase 2: last 2 feature blocks + head ───────────────────────────────
    for p in model.features.parameters():
        p.requires_grad = False
    # EfficientNet-B2 features has indices 0-8; unfreeze last 2 (7,8)
    for p in model.features[7].parameters():
        p.requires_grad = True
    for p in model.features[8].parameters():
        p.requires_grad = True
    opt2 = torch.optim.Adam(
        filter(lambda p: p.requires_grad, model.parameters()), lr=LR_TOP
    )
    sched2 = torch.optim.lr_scheduler.CosineAnnealingLR(opt2, T_max=EPOCHS_TOP)
    best_state, best_acc = train_phase(
        "Phase 2 — top blocks + head", model, train_loader, val_loader,
        criterion, opt2, sched2, EPOCHS_TOP, best_state, best_acc
    )

    # ── Phase 3: full fine-tune ──────────────────────────────────────────────
    for p in model.parameters():
        p.requires_grad = True
    opt3 = torch.optim.Adam(model.parameters(), lr=LR_FULL)
    sched3 = torch.optim.lr_scheduler.CosineAnnealingLR(opt3, T_max=EPOCHS_FULL)
    best_state, best_acc = train_phase(
        "Phase 3 — full fine-tune", model, train_loader, val_loader,
        criterion, opt3, sched3, EPOCHS_FULL, best_state, best_acc
    )

    print(f"\n✓ Best validation accuracy: {best_acc:.1%}")

    # ── Export ONNX ──────────────────────────────────────────────────────────
    print(f"Exporting ONNX → {MODEL_PATH} …")
    model.load_state_dict(best_state)
    model.eval().cpu()
    dummy = torch.zeros(1, 3, IMG_SIZE, IMG_SIZE)
    torch.onnx.export(
        model, dummy, str(MODEL_PATH),
        input_names=["image"], output_names=["logits"],
        dynamic_axes={"image": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
    )
    with open(CLASS_PATH, "w", encoding="utf-8") as f:
        json.dump(CLASSES, f, ensure_ascii=False, indent=2)

    print(f"✓ model.onnx saved")
    print(f"✓ classes.json saved: {[c['ar'] for c in CLASSES]}")
    print("\nRestart the backend to load the new CNN.")


if __name__ == "__main__":
    run()
