

import { RoutingNetworkOptions, RoutablePoi, SignpostWithErrorInfo } from '../../types/hikar';
import { useRef, useEffect } from 'react';
import type { LonLat } from 'locar';
import type { FeatureCollection, Point, LineString } from 'geojson';


export default function useRouting(options: {
    routingNetworkOptions: RoutingNetworkOptions,
    onDataUpdated: (status: string[]) => void,
    onSignpostFound: (signpost: SignpostWithErrorInfo) => void
}) {

    let worker = useRef<Worker | null>(null);
    useEffect(() => {

        if (!worker.current) {
            worker.current = new Worker(new URL("../worker.ts", import.meta.url), { type: 'module' });


            worker.current.onmessage = e => {

                switch (e.data.type) {
                    case 'dataUpdated':

                        options.onDataUpdated(e.data.data);
                        break;
                    case 'checkJunctionFinished':

                        options.onSignpostFound(e.data.data);
                        break;
                }
            };

            worker.current.postMessage({ type: "createObjects", "data": { routingNetworkOptions: options.routingNetworkOptions } });
        }
    }, [])

    return {
        updateRoutingNetwork: (allWaysForRouting: FeatureCollection<LineString>, newRoutablePois: FeatureCollection<Point>) => {

            worker.current?.postMessage({ type: "updateData", data: { ways: allWaysForRouting, pois: newRoutablePois } });
        },
        addRoutablePoi: (f: RoutablePoi) => {

            worker.current?.postMessage({ type: "addRoutablePoi", data: f });
        },
        findSignpostAtLonLat: (lonLat: LonLat) => {

            worker.current?.postMessage({ type: "checkJunction", data: lonLat });
        }
    }
}
