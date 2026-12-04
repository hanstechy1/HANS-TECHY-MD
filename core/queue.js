class Queue {
  constructor(concurrency = 10) {
    this.concurrency = concurrency;
    this.active = 0;
    this.items = [];
  }

  add(fn) {
    return new Promise((resolve, reject) => {
      this.items.push({ fn, resolve, reject });
      this.next();
    });
  }

  next() {
    while (this.active < this.concurrency && this.items.length) {
      const { fn, resolve, reject } = this.items.shift();
      this.active++;
      Promise.resolve()
        .then(fn)
        .then(resolve, reject)
        .finally(() => {
          this.active--;
          this.next();
        });
    }
  }

  get size() {
    return this.items.length;
  }
}

module.exports = Queue;
