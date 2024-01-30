class EventEmitter {
  private events: { [key: string]: Function[] } = {};

  constructor() {}

  public on = (eventName: string, callback: Function) => {
    if (!this.events[eventName]) {
      this.events[eventName] = [];
    }

    this.events[eventName].push(callback);
  };

  public emit = (eventName: string) => {
    if (!this.events[eventName]) {
      return;
    }

    this.events[eventName].forEach((callback) => {
      callback();
    });
  };
}
