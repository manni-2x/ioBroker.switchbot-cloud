/**
 * Device Manager
 *
 * Handles device discovery and state management
 */

'use strict';

const CommandMapper = require('./command-mapper');

class DeviceManager {
    constructor(adapter, api, errorHandler) {
        this.adapter = adapter;
        this.api = api;
        this.errorHandler = errorHandler;
        this.log = adapter.log;
        this.devices = new Map();
        this.deviceStates = new Map();
        this.commandMapper = new CommandMapper();
        this.relayTimers = new Map();
        
        // Device type mappings
        this.deviceTypes = {
            // Physical devices
            'Bot': {
                type: 'bot',
                commands: ['turnOn', 'turnOff', 'press'],
                states: { power: 'boolean', battery: 'number' }
            },
            'Curtain': {
                type: 'curtain',
                commands: ['turnOn', 'turnOff', 'setPosition'],
                states: { slidePosition: 'number', moving: 'boolean', battery: 'number' }
            },
            'Curtain3': {
                type: 'curtain3',
                commands: ['turnOn', 'turnOff', 'setPosition'],
                states: { slidePosition: 'number', moving: 'boolean', battery: 'number' }
            },
            'Smart Lock': {
                type: 'lock',
                commands: ['lock', 'unlock'],
                states: { lockState: 'string', battery: 'number' }
            },
            'Smart Lock Pro': {
                type: 'lockpro',
                commands: ['lock', 'unlock'],
                states: { lockState: 'string', battery: 'number' }
            },
            'Smart Lock Ultra': {
                type: 'lockultra',
                commands: ['lock', 'unlock'],
                states: { lockState: 'string', battery: 'number' }
            },
            'Meter': {
                type: 'meter',
                commands: [],
                states: { temperature: 'number', humidity: 'number', battery: 'number' }
            },
            'MeterPlus': {
                type: 'meterplus',
                commands: [],
                states: { temperature: 'number', humidity: 'number', battery: 'number' }
            },
            'MeterPro': {
                type: 'meterpro',
                commands: [],
                states: { temperature: 'number', humidity: 'number', battery: 'number' }
            },
            'MeterPro(CO2)': {
                type: 'meterproco2',
                commands: [],
                states: { temperature: 'number', humidity: 'number', battery: 'number', CO2: 'number' }
            },
            'WoIOSensor': {
                type: 'outdoormeter',
                commands: [],
                states: { temperature: 'number', humidity: 'number', battery: 'number' }
            },
            'Plug': {
                type: 'plug',
                commands: ['turnOn', 'turnOff'],
                states: { power: 'boolean', voltage: 'number', weight: 'number', electricityOfDay: 'number' }
            },
            'Plug Mini (US)': {
                type: 'plugminus',
                commands: ['turnOn', 'turnOff'],
                states: { power: 'boolean' }
            },
            'Plug Mini (JP)': {
                type: 'plugminijp',
                commands: ['turnOn', 'turnOff'],
                states: { power: 'boolean' }
            },
            'Plug Mini (EU)': {
                type: 'plugminieu',
                commands: ['turnOn', 'turnOff'],
                states: { power: 'boolean' }
            },
            'Color Bulb': {
                type: 'colorbulb',
                commands: ['turnOn', 'turnOff', 'setBrightness', 'setColor', 'setColorTemperature'],
                states: { power: 'boolean', brightness: 'number', color: 'string', colorTemperature: 'number' }
            },
            'Strip Light': {
                type: 'striplight',
                commands: ['turnOn', 'turnOff', 'setBrightness', 'setColor'],
                states: { power: 'boolean', brightness: 'number', color: 'string' }
            },
            'Humidifier': {
                type: 'humidifier',
                commands: ['turnOn', 'turnOff', 'setMode'],
                states: { power: 'boolean', humidity: 'number', temperature: 'number', nebulizationEfficiency: 'number', auto: 'boolean', childLock: 'boolean', sound: 'boolean', lackWater: 'boolean' }
            },
            'Motion Sensor': {
                type: 'motionsensor',
                commands: [],
                states: { moveDetected: 'boolean', brightness: 'string', battery: 'number' }
            },
            'Contact Sensor': {
                type: 'contactsensor',
                commands: [],
                states: { openState: 'string', moveDetected: 'boolean', brightness: 'string', battery: 'number' }
            },
            'Water Detector': {
                type: 'waterdetector',
                commands: [],
                states: { status: 'number', battery: 'number' }
            },
            'Hub Mini': {
                type: 'hubmini',
                commands: [],
                states: {}
            },
            'Hub Mini2': {
                type: 'hubmini2',
                commands: [],
                states: {}
            },
            'Hub 2': {
                type: 'hub2',
                commands: [],
                states: { temperature: 'number', humidity: 'number', lightLevel: 'number' }
            },
            'Relay Switch 2PM': {
                type: 'blinds',
                commands: ['open', 'close', 'pause', 'setBlindPosition'],
                states: { 
                    open: 'boolean',
                    close: 'boolean',
                    pause: 'boolean',
                    slidePosition: 'number', 
                    isStuck: 'boolean', 
                    online: 'boolean',
                    switch1Power: 'number',
                    switch1Voltage: 'number',
                    switch1ElectricCurrent: 'number',
                    switch2Power: 'number',
                    switch2Voltage: 'number',
                    switch2ElectricCurrent: 'number',
                    moving: 'boolean'
                }
            }
        };
    }

    /**
     * Discover and create all devices
     */
    async discoverDevices() {
        try {
            this.log.info('Starting device discovery...');
            const deviceData = await this.api.getDevices();

            // Process physical devices
            for (const device of deviceData.deviceList) {
                await this.createDevice(device, 'physical');
            }

            // Process IR remote devices
            for (const device of deviceData.infraredRemoteList) {
                await this.createDevice(device, 'infrared');
            }

            this.log.info(`Device discovery completed. Found ${this.devices.size} devices.`);

        } catch (error) {
            this.log.error(`Device discovery failed: ${error.message}`);
            throw error;
        }
    }

    /**
     * Create device objects and states
     */
    async createDevice(deviceInfo, category) {
        const deviceId = deviceInfo.deviceId;
        const deviceName = deviceInfo.deviceName || deviceId;
        const deviceType = deviceInfo.deviceType || deviceInfo.remoteType;

        this.log.debug(`Creating device: ${deviceName} (${deviceType})`);

        // Store device info
        this.devices.set(deviceId, {
            ...deviceInfo,
            category,
            type: deviceType
        });

        // Create device channel
        await this.adapter.setObjectNotExistsAsync(deviceId, {
            type: 'channel',
            common: {
                name: deviceName,
                type: deviceType
            },
            native: deviceInfo
        });

        // Create device states based on type
        if (category === 'physical') {
            await this.createPhysicalDeviceStates(deviceId, deviceType);
        } else {
            await this.createInfraredDeviceStates(deviceId, deviceType);
        }

        // Subscribe to state changes for controllable devices
        if (this.hasControllableStates(deviceType)) {
            this.adapter.subscribeStates(`${deviceId}.*`);
        }
    }

    /**
     * Create states for physical devices
     */
    async createPhysicalDeviceStates(deviceId, deviceType) {
        const typeInfo = this.deviceTypes[deviceType];
        if (!typeInfo) {
            this.log.warn(`Unknown device type: ${deviceType}. Creating basic states.`);
            return;
        }

        // Create common info states
        await this.adapter.setObjectNotExistsAsync(`${deviceId}.info`, {
            type: 'channel',
            common: { name: 'Device Information' },
            native: {}
        });

        await this.adapter.setObjectNotExistsAsync(`${deviceId}.info.deviceType`, {
            type: 'state',
            common: {
                name: 'Device Type',
                type: 'string',
                role: 'info.name',
                read: true,
                write: false
            },
            native: {}
        });

        await this.adapter.setStateAsync(`${deviceId}.info.deviceType`, deviceType, true);

        // Create common API states that all devices have
        const commonApiStates = {
            deviceId: { type: 'string', role: 'info.id' },
            hubDeviceId: { type: 'string', role: 'info.id' },
            version: { type: 'string', role: 'info.firmware' }
        };

        for (const [stateName, config] of Object.entries(commonApiStates)) {
            await this.adapter.setObjectNotExistsAsync(`${deviceId}.${stateName}`, {
                type: 'state',
                common: {
                    name: stateName,
                    type: config.type,
                    role: config.role,
                    read: true,
                    write: false
                },
                native: {}
            });
        }

        // Create status states based on device type
        for (const [stateName, stateType] of Object.entries(typeInfo.states)) {
            await this.createDeviceState(deviceId, stateName, stateType, false);
        }

        // Create command states for controllable devices
        for (const command of typeInfo.commands) {
            await this.createCommandState(deviceId, command);
        }
    }

    /**
     * Create states for infrared devices
     */
    async createInfraredDeviceStates(deviceId, deviceType) {
        // Create basic info for IR devices
        await this.adapter.setObjectNotExistsAsync(`${deviceId}.info`, {
            type: 'channel',
            common: { name: 'Device Information' },
            native: {}
        });

        await this.adapter.setObjectNotExistsAsync(`${deviceId}.info.remoteType`, {
            type: 'state',
            common: {
                name: 'Remote Type',
                type: 'string',
                role: 'info.name',
                read: true,
                write: false
            },
            native: {}
        });

        await this.adapter.setStateAsync(`${deviceId}.info.remoteType`, deviceType, true);

        // Create basic control state for IR devices
        await this.adapter.setObjectNotExistsAsync(`${deviceId}.command`, {
            type: 'state',
            common: {
                name: 'Send Command',
                type: 'string',
                role: 'text',
                read: false,
                write: true,
                desc: 'Send IR command (JSON format)'
            },
            native: {}
        });

        this.adapter.subscribeStates(`${deviceId}.command`);
    }

    /**
     * Create device state
     */
    async createDeviceState(deviceId, stateName, stateType, writable = false) {
        const stateId = `${deviceId}.${stateName}`;
        
        const roleMap = {
            'power': 'switch.power',
            'temperature': 'value.temperature',
            'humidity': 'value.humidity',
            'battery': 'value.battery',
            'brightness': 'level.dimmer',
            'slidePosition': 'level.blind',
            'lockState': 'sensor.lock',
            'moveDetected': 'sensor.motion',
            'openState': 'sensor.door',
            'CO2': 'value.co2',
            'open': 'button.close.blind',
            'close': 'button.close.blind',
            'pause': 'button.stop'
        };

        //const regex = new RegExp(`'button'|'level'`, 'g');
        //if(roleMap[stateName] && roleMap[stateName].match(regex)) { writable = true; }
        if(roleMap[stateName] && (roleMap[stateName].match('button') || roleMap[stateName].match('level'))) { writable = true; }
        
        const unit = this.getStateUnit(stateName);
        const objectDef = {
            type: 'state',
            common: {
                name: stateName,
                type: stateType,
                role: roleMap[stateName] || 'state',
                read: true,
                write: writable
            },
            native: {}
        };

        // Add unit if available
        if (unit !== undefined) {
            objectDef.common.unit = unit;
        }

        await this.adapter.setObjectNotExistsAsync(stateId, objectDef);
    }

    /**
     * Create command state
     */
    async createCommandState(deviceId, command) {
        const stateId = `${deviceId}.${command}`;

        await this.adapter.setObjectNotExistsAsync(stateId, {
            type: 'state',
            common: {
                name: command,
                type: 'mixed',
                role: 'button',
                read: false,
                write: true,
                desc: `Execute ${command} command`
            },
            native: {}
        });
    }

    /**
     * Get unit for state
     */
    getStateUnit(stateName) {
        const units = {
            'temperature': '°C',
            'humidity': '%',
            'battery': '%',
            'brightness': '%',
            'slidePosition': '%',
            'voltage': 'V',
            'weight': 'kg',
            'electricityOfDay': 'kWh',
            'electricCurrent': 'mA',
            'CO2': 'ppm',
            'power': 'W',
            'colorTemperature': 'K',
            'nebulizationEfficiency': '%',
            'lightLevel': ''
        };
        return units[stateName] || '';
    }

    /**
     * Check if device type has controllable states
     */
    hasControllableStates(deviceType) {
        const typeInfo = this.deviceTypes[deviceType];
        return typeInfo && typeInfo.commands.length > 0;
    }

    /**
     * Update all device states
     */
    async updateAllDeviceStates() {
        const physicalDevices = Array.from(this.devices.values()).filter(d => d.category === 'physical');

        for (const device of physicalDevices) {
            await this.errorHandler.safeExecute(async () => {
                await this.updateDeviceState(device.deviceId);
            }, `update device ${device.deviceId}`);
        }
    }

    /**
     * Update device state
     */
    async updateDeviceState(deviceId) {
        return await this.errorHandler.handleRateLimit(async () => {
            const status = await this.api.getDeviceStatus(deviceId);

            for (const [key, value] of Object.entries(status)) {
                const stateId = `${deviceId}.${key}`;

                // Get unit for this state
                const unit = this.getStateUnit(key);

                // Create object if it doesn't exist
                const objectDef = {
                    type: 'state',
                    common: {
                        name: key,
                        type: typeof value,
                        role: this.getStateRole(key),
                        read: true,
                        write: false
                    },
                    native: {}
                };

                // Add unit if available
                if (unit) {
                    objectDef.common.unit = unit;
                }

                await this.adapter.setObjectNotExistsAsync(stateId, objectDef);

                await this.adapter.setStateAsync(stateId, value, true);
            }
        });
    }

    /**
     * Get appropriate state role based on state name
     */
    getStateRole(stateName) {
        const roleMap = {
            temperature: 'value.temperature',
            humidity: 'value.humidity',
            battery: 'value.battery',
            power: 'switch.power',
            version: 'info.firmware',
            deviceId: 'info.id',
            deviceType: 'info.name',
            hubDeviceId: 'info.id',
            lockState: 'sensor.lock',
            doorState: 'sensor.door',
            brightness: 'value.brightness',
            lightLevel: 'value.brightness',
            CO2: 'value.ppm'
        };

        return roleMap[stateName] || 'state';
    }

    /**
     * Handle state changes
     */
    async handleStateChange(id, state) {
        const parts = id.split('.');
        if (parts.length < 3) return;

        const deviceId = parts[parts.length - 2];
        const stateName = parts[parts.length - 1];

        const device = this.devices.get(deviceId);
        if (!device) {
            this.log.warn(`Unknown device: ${deviceId}`);
            return;
        }

        if (device.category === 'infrared') {
            await this.handleInfraredCommand(deviceId, stateName, state.val);
        } else {
            await this.handlePhysicalDeviceCommand(deviceId, stateName, state.val);
        }
    }

    /**
     * Handle physical device commands
     * @param {string} deviceId - Device identifier
     * @param {string} command - Command name to execute
     * @param {any} value - Command parameter value
     * @returns {Promise<void>}
     * @throws {Error} If command execution fails
     */
    async handlePhysicalDeviceCommand(deviceId, stateName, stateVal) {
        // PhysicalDevices only:
        const command = stateName;
        try {
            const device = this.devices.get(deviceId);
            if (device && device.type === 'Relay Switch 2PM') {
                await this.handleBlindsCommand(deviceId, command, stateVal);
                return; // Ends here, all commands send
            }else {   
            // Map command to API format using CommandMapper
                commandData = this.commandMapper.mapCommand(command, stateVal);
            }
            if (!commandData) {
                this.log.warn(`Unknown command: ${command} for device ${deviceId}`);
                return;
            }

            await this.api.sendCommand(deviceId, commandData);
            this.log.info(`Command ${command} sent to device ${deviceId}`);

            // Update device state after command
            setTimeout(() => {
                this.updateDeviceState(deviceId).catch(err =>
                    this.log.debug(`Failed to update device state after command: ${err.message}`)
                );
            }, 2000);

        } catch (error) {
            this.log.error(`Failed to send command ${command} to device ${deviceId}: ${error.message}`);
            throw error;
        }
    }
    
    /**
     * Handle blinds device commands
     * @param {string} deviceId - Device identifier
     * @param {string} command - Command name to execute
     * @param {any} value - Command parameter value
     */
    async handleBlindsCommand(deviceId, command, value) {
        let commandData = null;
        let _command    = command;
        // in case Blinds are moving or new command send, delete old Timer
        if (this.relayTimers.has(deviceId)) {
            clearTimeout(this.relayTimers.get(deviceId));
            this.relayTimers.delete(deviceId);
        }

        switch (command) {
            case('pause'):
                // PAUSE: Send turnOff an both relais one after another
                await this.handleBlindsPause(deviceId, 'stop');
                commandData = null;  // reset
                _command    = null;  // reset
                break; 
            case('position'):          // SP with value to be set
                _command = 'setBlindPosition';
                break;
            case('setBlindPosition'):  // button, value in 'slidePosition'
                _command = 'setBlindPosition';
                const valueSP = 'slidePosition';
                const stateId = `${this.adapter.namespace}.${deviceId}.${valueSP}`;
                const output = await this.adapter.getStateAsync(stateId); 
                value = output.val;
                break;
            default:
             // 1. For security reason turnOff all relais first
                //await this.api.sendCommand(deviceId, { command: 'turnOff', parameter: 'all', commandType: 'command' });
                await this.handleBlindsPause(deviceId, 'stop');
                commandData = null;
        }
        
        if(_command) {  // !== null
            // Map command to API format using CommandMapper
            commandData = this.commandMapper.mapCommand(_command, value);
            if (!commandData) {
                this.log.warn(`Unknown command: ${_command} for device ${deviceId}`);
            }
        }
        
        if(commandData && _command) {
            await this.api.sendCommand(deviceId, commandData);
            const output = value === 'default' ? `${_command}` : `${_command}:${value}`;
            this.log.info(`Command ${output} sent to device ${deviceId}`);
            // reset Button in ioB-state
            const stateId = `${this.adapter.namespace}.${deviceId}.${_command}`;
            await this.adapter.setStateAsync(stateId, false, true); // val: false, ack: true
        }

        if(_command) {
            // Set 120-Sec. Auto-Off Timer for open/close  (Fallback add. internal calibration)
            if (_command === 'open' || _command === 'close' || _command === 'setBlindPosition') {
                const timer = setTimeout(async () => {
                    try {
                        this.log.debug(`Safety Auto-Off triggered for ${deviceId} after 120s`);
                        await this.handleBlindsPause(deviceId, 'break');
                        commandData = null;
                    } catch (err) {
                        this.log.error(`Safety Auto-Off failed: ${err.message}`);
                    }
                }, 120000); // 120 seconds
                this.relayTimers.set(deviceId, timer);
            }
        }
    }
     /**
     * Handle blinds pause command
     * @param {string} deviceId - Device identifier
     * @param {string} command - Command name to execute
     */
    async handleBlindsPause(deviceId, command) {
        let commandData = null;
        try {
            switch(command) {
                case('pause'):
                    commandData = this.commandMapper.mapCommand('pause', 'default'); //('setOff', 'all');
                    if(commandData) {
                        await this.api.sendCommand(deviceId, commandData);
                        this.log.info(`Command ${command} sent to device ${deviceId}`);
                    }else {
                        this.log.warn(`Unknown command: ${command} for device ${deviceId}`);
                    }
                    break;
                case('break'):
                    commandData = this.commandMapper.mapCommand('break', 'default'); //('setOff', 'all');
                    if(commandData) {
                        await this.api.sendCommand(deviceId, commandData);
                        this.log.info(`Command ${command} sent to device ${deviceId}`);
                    }else {
                        this.log.warn(`Unknown command: ${command} for device ${deviceId}`);
                    }
                    break; 
                case('stop'):
                    commandData = this.commandMapper.mapCommand('stop', 'default'); //('setOff', 'all');
                    if(commandData) {
                        await this.api.sendCommand(deviceId, commandData);
                        this.log.info(`Command ${command} sent to device ${deviceId}`);
                    }else {
                        this.log.warn(`Unknown command: ${command} for device ${deviceId}`);
                    }
                    break; 
                default:
                    // if all not works
                    commandData = this.commandMapper.mapCommand('stop', '1');
                    if(commandData) {
                        await this.api.sendCommand(deviceId, commandData);
                        this.log.info(`Command ${command} sent to device ${deviceId}`);
                    }
                     commandData = this.commandMapper.mapCommand('stop', '2');
                    if(commandData) {
                        await this.api.sendCommand(deviceId, commandData);
                        this.log.info(`Command ${command} sent to device ${deviceId}`);
                    }
            } //switch
        } catch (err) {
            this.log.error(`Setting Pause failed: ${err.message}`);
        }
        // 2. reset IoB SP
        // reset Button in ioB-State
        const _command = 'pause';
        const stateId = `${this.adapter.namespace}.${deviceId}.${_command}`;
        await this.adapter.setStateAsync(stateId, false, true); // val: false, ack: true
        
        // 3. Wait 300ms 
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    
    /**
     * Handle infrared device commands
     * @param {string} deviceId - Device identifier
     * @param {string} stateName - State name being changed
     * @param {string|object} value - Command value (JSON string or object)
     * @returns {Promise<void>}
     * @throws {Error} If command execution fails
     */
    async handleInfraredCommand(deviceId, stateName, stateVal) {
        if (stateName !== 'command') return;
        
        try {
            const commandData = await this.resolveCommand(stateVal);
            /*
            let commandData;
            if (typeof state === 'string') {
                try {
                    const parts = state.splitt('-');
                    const command = parts[0];
                    const value   = parts[1] ? parts[1] : 'default';
                    commandData = this.commandMapper.mapCommand(command, value);
                } catch {
                    commandData = { command: state, parameter: 'default' };
                }
            } else {
                commandData = JSON.parse(state);
                //commandData = state;
            }
            */
            await this.api.sendCommand(deviceId, commandData);
            this.log.info(`IR command sent to device ${deviceId}: ${JSON.stringify(commandData)}`);

        } catch (error) {
            this.log.error(`Failed to send IR command to device ${deviceId}: ${error.message}`);
            throw error;
        }
    }

    async resolveCommand(state) {
         let parts;
         let command;
         let value = 'default';
         try {
            let commandData;
            if (typeof state === 'string') {
                try {
                    parts =  state.toLowerCase().split(/[-–—:_ ]/);
                    let parts_length = parts.length;
                    let lastPartIsNumber = !isNaN(parts[parts.length - 1]);
                    value = lastPartIsNumber ? JSON.parse(parts[parts.length - 1]) : 'default';
                    if(lastPartIsNumber) parts_length -= 1;
                    switch(parts_length) {
                        case(1):
                            command = parts[0]; break;
                        default:
                            command = parts[0] + parts[1];
                    };
                    commandData = this.commandMapper.mapCommand(command, value);
                } catch {
                    //commandData = { command: state, parameter: 'default' };
                    commandData = this.commandMapper.mapCommand(state, value);
                }
            } else {
                commandData = JSON.parse(state);
                //commandData = state;
            }

             return commandData;
           
        } catch (error) {
            this.log.error(`Failed to send IR command to device ${deviceId}: ${error.message}`);
            throw error;
        }
    }
}

module.exports = DeviceManager;
