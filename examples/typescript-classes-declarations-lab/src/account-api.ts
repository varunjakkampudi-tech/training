export interface AccountRecord {
  readonly id: string;
  readonly name: string;
}

export class AccountDirectory {
  readonly #records: ReadonlyMap<string, AccountRecord>;

  constructor(records: readonly AccountRecord[]) {
    this.#records = new Map(records.map((record) => [record.id, record]));
  }

  find(id: string): AccountRecord | undefined {
    return this.#records.get(id);
  }
}
