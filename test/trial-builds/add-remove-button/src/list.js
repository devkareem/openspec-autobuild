export class PackingList {
  things = [];
  #nextId = 1;

  add(thing) {
    this.things.push({ ...thing, id: this.#nextId++, packed: false });
  }

  remove(id) {
    this.things = this.things.filter((thing) => thing.id !== id);
  }

  /** The things with these ids are packed, and all others are not. */
  setPacked(ids) {
    for (const thing of this.things) thing.packed = ids.includes(thing.id);
  }
}
