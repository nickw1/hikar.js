import SignpostManager from './SignpostManager';
import RoutingNetwork from './RoutingNetwork';


let sMgr: SignpostManager | null = null, routingNetwork: RoutingNetwork | null = null;

onmessage = e => {
    
    switch (e.data.type) {
        case 'updateData':
          
            if (routingNetwork !== null) {
                const data = routingNetwork.update(e.data.data.ways, e.data.data.pois); 
                postMessage({ type: 'dataUpdated', data });
            } 
            break;

        case 'checkJunction':
 
            if (sMgr !== null) {
                const sign = sMgr.updatePos(e.data.data);
                postMessage({ type: 'checkJunctionFinished', data: sign });
            } 
           
            break;

        case 'createObjects':

            routingNetwork = new RoutingNetwork(e.data.data.routingNetworkOptions);
            sMgr = new SignpostManager({
                routingNetwork,
            });
            break;

        case 'addRoutablePoi':
            sMgr?.addRoutablePoi(e.data.data);
    }
};
