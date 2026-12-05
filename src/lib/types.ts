export type DeckStatus = "ACTIVE" | "INACTIVE" | "SWAP_PENDING";

export type CardCategory =
  | "Creature"
  | "Instant"
  | "Sorcery"
  | "Artifact"
  | "Enchantment"
  | "Planeswalker"
  | "Land"
  | "Other";

export interface CustomArt {
  imageUri: string;
  artCropUri: string;
  setCode: string;
  setName: string;
  collectorNumber?: string;
  releasedAt?: string;
}

export interface UserProfile {
  id: string;
  email: string | null;
  displayName: string;
  isGuest: boolean;
  createdAt: string;
}

export interface DeckSummary {
  id: string;
  userId: string;
  name: string;
  commanderName: string | null;
  commanderArtCrop: string | null;
  commanderImage: string | null;
  sleeveColor: string;
  status: DeckStatus;
  totalCards: number;
  verifiedCards: number;
  pendingTasksCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeckCard {
  id: string;
  deckId: string;
  name: string;
  qty: number;
  checkedCount: number;
  manaCost: string | null;
  typeLine: string | null;
  category: CardCategory;
  imageUri: string | null;
  artCropUri: string | null;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  customArt: CustomArt | null;
}

export interface CrossDeckOwnerEntry {
  deckId: string;
  deckName: string;
  commanderImage: string | null;
  commanderArtCrop: string | null;
  sleeveColor: string;
  status: DeckStatus;
  checkedCount: number;
  customArt: CustomArt | null;
  setCode: string | null;
  setName: string | null;
}

export interface TransferTask {
  id: string;
  userId: string;
  destinationDeckId: string;
  donorDeckId: string;
  donorDeckName: string;
  donorCommanderImage: string | null;
  donorSleeveColor: string;
  cardName: string;
  cardImageUri: string | null;
  cardSetCode: string | null;
  cardSetName: string | null;
  qty: number;
  completed: boolean;
  carriedCustomArt: CustomArt | null;
  createdAt: string;
  completedAt: string | null;
}

export type AuditActionType =
  | "SWAP"
  | "TRANSFER_IN"
  | "TRANSFER_OUT"
  | "VERIFY"
  | "IMPORT"
  | "ACTIVATE"
  | "DEACTIVATE"
  | "COMMANDER"
  | "CREATED";

export interface AuditLogEntry {
  id: string;
  userId: string;
  deckId: string;
  actionType: AuditActionType;
  message: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface DeckDetailResponse {
  deck: DeckSummary;
  cards: DeckCard[];
  transferTasks: TransferTask[];
  auditLogs: AuditLogEntry[];
  crossDeckOwnership: Record<string, CrossDeckOwnerEntry[]>;
}

export interface ConflictDonorOption {
  deckId: string;
  deckName: string;
  commanderName: string | null;
  commanderImage: string | null;
  commanderArtCrop: string | null;
  sleeveColor: string;
  status: DeckStatus;
  availableQty: number;
  customArt: CustomArt | null;
  setCode: string | null;
  setName: string | null;
}

export interface ConflictCardItem {
  cardId: string;
  cardName: string;
  neededQty: number;
  imageUri: string | null;
  setCode: string | null;
  setName: string | null;
  customArt: CustomArt | null;
  donors: ConflictDonorOption[];
}

export interface DonorDeckStrategy {
  deckId: string;
  deckName: string;
  commanderName: string | null;
  commanderImage: string | null;
  commanderArtCrop: string | null;
  sleeveColor: string;
  status: DeckStatus;
  coveredCardNames: string[];
  coveredCopies: number;
  totalConflictCopies: number;
  coveragePct: number;
  isSingleDeckMatch: boolean;
}

export interface ConflictAnalysisResponse {
  deckId: string;
  deckName: string;
  commanderImage: string | null;
  commanderArtCrop: string | null;
  totalCards: number;
  verifiedCards: number;
  totalConflictCards: number;
  totalConflictCopies: number;
  conflicts: ConflictCardItem[];
  donorStrategies: DonorDeckStrategy[];
}

export interface ScryfallCardMeta {
  name: string;
  manaCost: string | null;
  typeLine: string | null;
  category: CardCategory;
  imageUri: string | null;
  artCropUri: string | null;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  releasedAt?: string | null;
}
