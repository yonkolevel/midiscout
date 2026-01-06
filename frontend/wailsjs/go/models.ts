export namespace devices {
	
	export class MIDIDevice {
	    Name: string;
	    Manufacturer: string;
	    DeviceID: number;
	
	    static createFrom(source: any = {}) {
	        return new MIDIDevice(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Name = source["Name"];
	        this.Manufacturer = source["Manufacturer"];
	        this.DeviceID = source["DeviceID"];
	    }
	}

}

